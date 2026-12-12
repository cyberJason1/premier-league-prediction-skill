const fs = require('fs');
const path = require('path');

const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach(line => {
        const [k, ...v] = line.split('=');
        if (k && v.length) process.env[k.trim()] = v.join('=').trim();
    });
}

const FD_TOKEN = process.env.FD_TOKEN;
const SEASON   = process.env.SEASON || '';
const DATA_FILE = path.join(__dirname, 'data.json');

const TEAM_MAP = [
    ['wolverhampton', '狼队'], ['wolves', '狼队'], ['brighton', '布莱顿'], ['manchester city', '曼城'],
    ['manchester united', '曼联'], ['newcastle', '纽卡斯尔联'], ['nottingham forest', '诺丁汉森林'],
    ['tottenham', '热刺'], ['aston villa', '阿斯顿维拉'], ['crystal palace', '水晶宫'],
    ['west ham', '西汉姆联'], ['leeds united', '利兹联'], ['leeds', '利兹联'],
    ['sunderland', '桑德兰'], ['bournemouth', '伯恩茅斯'], ['brentford', '布伦特福德'],
    ['everton', '埃弗顿'], ['fulham', '富勒姆'], ['burnley', '伯恩利'],
    ['liverpool', '利物浦'], ['chelsea', '切尔西'], ['arsenal', '阿森纳'],
    ['hull city', '赫尔城'], ['coventry', '考文垂'], ['ipswich', '伊普斯维奇'],
    ['leicester', '莱斯特城'], ['southampton', '南安普顿'], ['sheffield united', '谢菲尔德联'],
    ['luton', '卢顿'], ['norwich', '诺维奇'], ['watford', '沃特福德'], ['middlesbrough', '米德尔斯堡'],
    ['west brom', '西布朗'], ['stoke', '斯托克城'], ['swansea', '斯旺西'], ['cardiff', '卡迪夫城']
];

function toChinese(name) {
    if (!name) return null;
    const lower = name.toLowerCase();
    for (const [en, zh] of TEAM_MAP) {
        if (lower.includes(en)) return zh;
    }
    return null;
}

// ★ 新增：FPL 队名映射（解决伤病匹配不上的问题）
const FPL_TO_FD_MAP = {
    'Man City': 'Manchester City FC', 'Man Utd': 'Manchester United FC',
    'Spurs': 'Tottenham Hotspur FC', 'Nott\'m Forest': 'Nottingham Forest FC',
    'Brighton': 'Brighton & Hove Albion FC', 'Newcastle': 'Newcastle United FC',
    'West Ham': 'West Ham United FC', 'Wolves': 'Wolverhampton Wanderers FC',
    'Leicester': 'Leicester City FC', 'Ipswich': 'Ipswich Town FC',
    'Bournemouth': 'AFC Bournemouth', 'Arsenal': 'Arsenal FC',
    'Aston Villa': 'Aston Villa FC', 'Brentford': 'Brentford FC',
    'Chelsea': 'Chelsea FC', 'Crystal Palace': 'Crystal Palace FC',
    'Everton': 'Everton FC', 'Fulham': 'Fulham FC', 'Liverpool': 'Liverpool FC',
    'Southampton': 'Southampton FC'
};

function getFplTeamName(fdName) {
    for (const [fplName, mappedFdName] of Object.entries(FPL_TO_FD_MAP)) {
        if (mappedFdName === fdName) return fplName;
    }
    return fdName.replace(' FC', ''); // 兜底
}

// ★ 新增：队徽异常兜底
const CREST_OVERRIDES = {
    'AFC Bournemouth': 'https://crests.football-data.org/1044.png'
};

// ★ 修改：加入 429 限流重试机制
async function fetchJSON(url, headers, retries = 3) {
    try {
        const res = await fetch(url, { headers });
        if (res.status === 429) {
            if (retries > 0) {
                console.log('⚠️ 触发限流(429)，等待 10 秒后重试...');
                await new Promise(r => setTimeout(r, 10000));
                return fetchJSON(url, headers, retries - 1);
            }
            throw new Error('HTTP 429 Too Many Requests');
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } catch (e) {
        throw e;
    }
}

async function fetchFPLInjuries() {
    try {
        const data = await fetchJSON('https://fantasy.premierleague.com/api/bootstrap-static/');
        const teams = data.teams;
        const elements = data.elements;

        const teamMap = {};
        teams.forEach(t => { teamMap[t.id] = t.name; });

        const injuriesByTeam = {};
        elements.forEach(p => {
            if (p.status !== 'a') {
                const teamName = teamMap[p.team];
                if (!injuriesByTeam[teamName]) injuriesByTeam[teamName] = [];
                injuriesByTeam[teamName].push({
                    name: p.web_name,
                    status: p.status,
                    news: p.news || '',
                    chance: p.chance_of_playing_next_round
                });
            }
        });
        return injuriesByTeam;
    } catch (e) {
        console.log('⚠️ FPL 伤病拉取失败:', e.message);
        return {};
    }
}

async function fetchH2H(matchId) {
    try {
        const res = await fetchJSON(`https://api.football-data.org/v4/matches/${matchId}/head2head`, { 'X-Auth-Token': FD_TOKEN });
        return (res.matches || []).slice(0, 5).map(m => ({
            date: m.utcDate,
            home: toChinese(m.homeTeam.name) || m.homeTeam.name,
            away: toChinese(m.awayTeam.name) || m.awayTeam.name,
            score: `${m.score.fullTime.home ?? 0}-${m.score.fullTime.away ?? 0}`
        }));
    } catch (e) {
        return [];
    }
}

async function main() {
    console.log('🚀 数据更新开始...');
    const seasonQ = SEASON ? `?season=${SEASON}` : '';

    console.log('⚽ 正在拉取赛程...');
    const fd = await fetchJSON(`https://api.football-data.org/v4/competitions/PL/matches${seasonQ}`, { 'X-Auth-Token': FD_TOKEN });
    const fixtures = (fd.matches || []).map(m => {
        const finished = m.status === 'FINISHED';
        return {
            id: m.id, round: m.matchday,
            home: toChinese(m.homeTeam.name) || m.homeTeam.name,
            away: toChinese(m.awayTeam.name) || m.awayTeam.name,
            homeEn: m.homeTeam.name, awayEn: m.awayTeam.name,
            homeCrest: CREST_OVERRIDES[m.homeTeam.name] || m.homeTeam.crest || '',
            awayCrest: CREST_OVERRIDES[m.awayTeam.name] || m.awayTeam.crest || '',
            kickoff: m.utcDate, finished,
            homeGoals: finished ? m.score.fullTime.home : null,
            awayGoals: finished ? m.score.fullTime.away : null,
            status: m.status
        };
    }).filter(f => f.home && f.away && f.round);
    console.log(`   ✅ 成功获取 ${fixtures.length} 场赛程`);

    console.log('📊 正在拉取积分榜...');
    let standings = [];
    try {
        const st = await fetchJSON(`https://api.football-data.org/v4/competitions/PL/standings${seasonQ}`, { 'X-Auth-Token': FD_TOKEN });
        const total = (st.standings || []).find(s => s.type === 'TOTAL');
        standings = (total?.table || []).map(r => ({
            position: r.position, team: toChinese(r.team.name) || r.team.name, teamEn: r.team.name,
            crest: CREST_OVERRIDES[r.team.name] || r.team.crest || '',
            played: r.playedGames, won: r.won, drawn: r.drawn, lost: r.lost,
            gf: r.goalsFor, ga: r.goalsAgainst, gd: r.goalDifference, points: r.points
        }));
        console.log(`   ✅ 成功获取 ${standings.length} 支球队数据`);
    } catch (e) {
        console.warn(`   ⚠️ 积分榜失败: ${e.message}`);
    }

    console.log('🏥 正在拉取 FPL 实时伤病数据...');
    const injuriesData = await fetchFPLInjuries();

    console.log('🔄 正在拉取未开赛比赛的历史交锋 (H2H)...');
    const now = new Date();
    let h2hCount = 0;
    for (const f of fixtures) {
        // 只为未来比赛拉取，限制 20 场
        if (!f.finished && new Date(f.kickoff) > now && h2hCount < 20) {
            f.h2h = await fetchH2H(f.id);

            // ★ 修复注入逻辑
            const homeFpl = getFplTeamName(f.homeEn);
            const awayFpl = getFplTeamName(f.awayEn);
            f.homeInjuries = injuriesData[homeFpl] || [];
            f.awayInjuries = injuriesData[awayFpl] || [];

            h2hCount++;
            console.log(`   ⏳ 已处理 ${h2hCount} 场 (等待 6.5 秒防止限流)...`);
            await new Promise(r => setTimeout(r, 6500)); // ★ 改为 6.5 秒防封
        } else {
            f.h2h = [];
            f.homeInjuries = [];
            f.awayInjuries = [];
        }
    }
    console.log(`   ✅ 已为 ${h2hCount} 场比赛注入伤病与交锋数据`);

    const finalData = { updatedAt: new Date().toISOString(), season: SEASON || 'current', fixtures, standings };
    fs.writeFileSync(DATA_FILE, JSON.stringify(finalData, null, 2), 'utf8');
    console.log(`\n🎉 大功告成！数据已全部保存。`);
}

main().catch(e => console.error('❌ 报错了:', e));