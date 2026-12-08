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

// ★ 补全了几乎所有英超和英冠常见球队
const TEAM_MAP = [
    ['wolverhampton', '狼队'], ['wolves', '狼队'],
    ['brighton', '布莱顿'],
    ['manchester city', '曼城'], ['man city', '曼城'],
    ['manchester united', '曼联'], ['man united', '曼联'], ['man utd', '曼联'],
    ['newcastle', '纽卡斯尔联'],
    ['nottingham forest', '诺丁汉森林'], ['forest', '诺丁汉森林'],
    ['tottenham', '热刺'], ['spurs', '热刺'],
    ['aston villa', '阿斯顿维拉'], ['villa', '阿斯顿维拉'],
    ['crystal palace', '水晶宫'],
    ['west ham', '西汉姆联'],
    ['leeds united', '利兹联'], ['leeds', '利兹联'],
    ['sunderland', '桑德兰'],
    ['bournemouth', '伯恩茅斯'],
    ['brentford', '布伦特福德'],
    ['everton', '埃弗顿'],
    ['fulham', '富勒姆'],
    ['burnley', '伯恩利'],
    ['liverpool', '利物浦'],
    ['chelsea', '切尔西'],
    ['arsenal', '阿森纳'],
    // 补充的英冠/升降机球队
    ['hull city', '赫尔城'], ['hull', '赫尔城'],
    ['coventry', '考文垂'],
    ['ipswich', '伊普斯维奇'],
    ['leicester', '莱斯特城'],
    ['southampton', '南安普顿'],
    ['sheffield united', '谢菲尔德联'], ['sheffield utd', '谢菲尔德联'],
    ['luton', '卢顿'],
    ['norwich', '诺维奇'],
    ['watford', '沃特福德'],
    ['middlesbrough', '米德尔斯堡'],
    ['west brom', '西布朗'], ['west bromwich', '西布朗'],
    ['stoke', '斯托克城'],
    ['swansea', '斯旺西'],
    ['cardiff', '卡迪夫城'],
    ['birmingham', '伯明翰'],
    ['derby', '德比郡'],
    ['qpr', '女王公园巡游者'], ['queens park rangers', '女王公园巡游者'],
    ['millwall', '米尔沃尔'],
    ['preston', '普雷斯顿'],
    ['bristol city', '布里斯托尔城'],
    ['blackburn', '布莱克本'],
    ['plymouth', '普利茅斯']
];

function toChinese(name) {
    if (!name) return null;
    const lower = name.toLowerCase();
    for (const [en, zh] of TEAM_MAP) {
        if (lower.includes(en)) return zh;
    }
    return null;
}

async function fetchJSON(url, headers) {
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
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
            homeCrest: m.homeTeam.crest || '', awayCrest: m.awayTeam.crest || '',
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
            crest: r.team.crest || '', played: r.playedGames, won: r.won, drawn: r.drawn, lost: r.lost,
            gf: r.goalsFor, ga: r.goalsAgainst, gd: r.goalDifference, points: r.points
        }));
        console.log(`   ✅ 成功获取 ${standings.length} 支球队数据`);
    } catch (e) {
        console.warn(`   ⚠️ 积分榜失败: ${e.message}`);
    }

    const finalData = { updatedAt: new Date().toISOString(), season: SEASON || 'current', fixtures, standings };
    fs.writeFileSync(DATA_FILE, JSON.stringify(finalData, null, 2), 'utf8');
    console.log(`\n🎉 大功告成！数据已保存，所有球队已汉化。`);
}

main().catch(e => console.error('❌ 报错了:', e));