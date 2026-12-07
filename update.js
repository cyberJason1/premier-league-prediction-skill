#!/usr/bin/env node
/**
 * 英超预测引擎 · 数据更新脚本 v17.2.5
 * 必需: FD_TOKEN   (football-data.org)
 * 可选: BZZOIRO_KEY (sports.bzzoiro.com) — 未配置则跳过量化预测
 * 可选: SEASON      — 指定赛季（如 2026），不填用当前赛季
 */
const fs = require('fs');
const path = require('path');

// ================== 1. 配置加载 ==================
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
    fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach(line => {
        const t = line.trim();
        if (!t || t.startsWith('#')) return;
        const i = t.indexOf('=');
        if (i === -1) return;
        const k = t.slice(0, i).trim();
        const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
        if (k && !process.env[k]) process.env[k] = v;
    });
}

const FD_TOKEN = process.env.FD_TOKEN;
const BZZ_KEY  = process.env.BZZOIRO_KEY || '';
const SEASON   = process.env.SEASON || '';

if (!FD_TOKEN) {
    console.error('❌ 缺少 FD_TOKEN，请在 .env 中配置 FD_TOKEN=...');
    process.exit(1);
}

const DATA_FILE = path.join(__dirname, 'data.json');

// ================== 2. 队名映射与规范化 ==================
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
    ['arsenal', '阿森纳']
];

function normalizeName(name) {
    if (!name) return '';
    return name.toLowerCase()
        .replace(/\b(fc|afc|united|city)\b/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function toChinese(name) {
    if (!name) return null;
    const lower = normalizeName(name);
    for (const [en, zh] of TEAM_MAP) {
        if (lower.includes(en)) return zh;
    }
    return null;
}

// ================== 3. 网络请求（带重试与 429 处理） ==================
async function fetchJSON(url, headers = {}, retries = 2) {
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            const res = await fetch(url, { headers });
            if (res.status === 429 && attempt < retries) {
                const wait = 1500 * (attempt + 1);
                console.warn(`⏳ 429 限流，${wait}ms 后重试...`);
                await new Promise(r => setTimeout(r, wait));
                continue;
            }
            if (!res.ok) throw new Error(`HTTP ${res.status} @ ${url}`);
            return await res.json();
        } catch (e) {
            if (attempt === retries) throw e;
            await new Promise(r => setTimeout(r, 1000));
        }
    }
}

// ================== 4. Dixon-Coles 模型 ==================
function dixonColesTau(x, y, lambda, mu, rho) {
    if (x === 0 && y === 0) return 1 - lambda * mu * rho;
    if (x === 0 && y === 1) return 1 + lambda * rho;
    if (x === 1 && y === 0) return 1 + mu * rho;
    if (x === 1 && y === 1) return 1 - rho;
    return 1;
}
function poissonPMF(k, lambda) {
    let p = Math.exp(-lambda);
    for (let i = 1; i <= k; i++) p *= lambda / i;
    return p;
}
function buildScoreGrid(lh, la, rho = -0.06) {
    const grid = [];
    let total = 0;
    for (let h = 0; h <= 10; h++) {
        for (let a = 0; a <= 10; a++) {
            let p = poissonPMF(h, lh) * poissonPMF(a, la) * dixonColesTau(h, a, lh, la, rho);
            if (p < 0) p = 0;
            grid.push({ h, a, prob: p });
            total += p;
        }
    }
    return grid.map(x => ({ ...x, prob: x.prob / total }));
}
function extractMarkets(grid) {
    let hw = 0, dr = 0, aw = 0, btts = 0, o25 = 0;
    for (const { h, a, prob } of grid) {
        if (h > a) hw += prob; else if (h === a) dr += prob; else aw += prob;
        if (h > 0 && a > 0) btts += prob;
        if (h + a > 2.5) o25 += prob;
    }
    const best = [...grid].sort((x, y) => y.prob - x.prob)[0];
    return { homeWin: hw, draw: dr, awayWin: aw, btts, over25: o25, score: `${best.h}-${best.a}` };
}

// ================== 5. 主流程 ==================
async function main() {
    console.log('🚀 英超预测引擎 · 数据更新开始');
    console.log(`   数据源: Football-Data${BZZ_KEY ? ' + Bzzorio' : ' (未配置 Bzzorio)'}`);
    const seasonQ = SEASON ? `?season=${SEASON}` : '';

    // --- 5.1 Football-Data 赛程 ---
    console.log('⚽ 拉取 Football-Data 赛程...');
    const fd = await fetchJSON(
        `https://api.football-data.org/v4/competitions/PL/matches${seasonQ}`,
        { 'X-Auth-Token': FD_TOKEN }
    );
    const fixtures = (fd.matches || []).map(m => {
        const finished = m.status === 'FINISHED';
        return {
            id: m.id,
            round: m.matchday,
            home: toChinese(m.homeTeam.name) || m.homeTeam.name,
            away: toChinese(m.awayTeam.name) || m.awayTeam.name,
            homeEn: m.homeTeam.name,
            awayEn: m.awayTeam.name,
            kickoff: m.utcDate,
            finished,
            homeGoals: finished ? m.score.fullTime.home : null,
            awayGoals: finished ? m.score.fullTime.away : null,
            status: m.status,
            predictions: null
        };
    }).filter(f => f.home && f.away && f.round);
    console.log(`   ✅ ${fixtures.length} 场赛程`);

    // --- 5.2 积分榜 ---
    console.log('📊 拉取英超实时积分榜...');
    let standings = [];
    try {
        const st = await fetchJSON(
            `https://api.football-data.org/v4/competitions/PL/standings${seasonQ}`,
            { 'X-Auth-Token': FD_TOKEN }
        );
        const total = (st.standings || []).find(s => s.type === 'TOTAL');
        standings = (total?.table || []).map(r => ({
            position: r.position,
            team: toChinese(r.team.name) || r.team.name,
            teamEn: r.team.name,
            played: r.playedGames,
            won: r.won,
            drawn: r.drawn,
            lost: r.lost,
            gf: r.goalsFor,
            ga: r.goalsAgainst,
            gd: r.goalDifference,
            points: r.points
        }));
        console.log(`   ✅ ${standings.length} 支球队`);
    } catch (e) {
        console.warn(`   ⚠️ 积分榜拉取失败: ${e.message}`);
    }

    // --- 5.3 Bzzorio 量化预测（核心修复：字符串队名 + 子资源预测） ---
    let enrichedCount = 0;
    if (BZZ_KEY) {
        console.log('🧠 拉取 Bzzorio 深度数据...');
        try {
            const lRes = await fetchJSON(
                'https://sports.bzzoiro.com/api/v2/leagues/?country=England',
                { 'Authorization': `Token ${BZZ_KEY}` }
            );
            const pl = (lRes.results || []).find(l => /premier league/i.test(l.name));
            if (!pl) throw new Error('在 Bzzorio 找不到英超联赛');

            // 查询今天起 120 天内的比赛
            const today = new Date();
            const future = new Date(today.getTime() + 120 * 24 * 60 * 60 * 1000);
            const dateFrom = today.toISOString().slice(0, 10);
            const dateTo = future.toISOString().slice(0, 10);

            const mRes = await fetchJSON(
                `https://sports.bzzoiro.com/api/v2/events/?league_id=${pl.id}&date_from=${dateFrom}&date_to=${dateTo}&limit=200`,
                { 'Authorization': `Token ${BZZ_KEY}` }
            );

            const bzzEvents = mRes.results || [];
            console.log(`   ℹ️ Bzzorio 返回了 ${bzzEvents.length} 场比赛`);

            // 匹配 + 获取预测
            for (const bm of bzzEvents) {
                // ★ 关键修复：home_team / away_team 是字符串，直接使用
                const hZh = toChinese(bm.home_team);
                const aZh = toChinese(bm.away_team);

                const fdMatch = fixtures.find(f => {
                    if (hZh && aZh) return f.home === hZh && f.away === aZh;
                    const fh = normalizeName(f.homeEn || f.home);
                    const fa = normalizeName(f.awayEn || f.away);
                    const bh = normalizeName(bm.home_team || '');
                    const ba = normalizeName(bm.away_team || '');
                    return (fh.includes(bh) || bh.includes(fh)) &&
                        (fa.includes(ba) || ba.includes(fa));
                });

                if (!fdMatch) continue;

                // ★ 关键修复：预测需通过 /events/{id}/prediction/ 子资源获取
                let prediction = null;
                try {
                    const p = await fetchJSON(
                        `https://sports.bzzoiro.com/api/v2/events/${bm.id}/prediction/`,
                        { 'Authorization': `Token ${BZZ_KEY}` }
                    );

                    if (p && (p.prob_home != null || p.xg_home != null)) {
                        if (p.xg_home != null && p.xg_away != null) {
                            // 优先用 xG 驱动 Dixon-Coles
                            const lh = +p.xg_home, la = +p.xg_away;
                            const mk = extractMarkets(buildScoreGrid(lh, la));
                            prediction = {
                                homeWin: Math.round(mk.homeWin * 100),
                                draw: Math.round(mk.draw * 100),
                                awayWin: Math.round(mk.awayWin * 100),
                                score: mk.score,
                                btts: Math.round(mk.btts * 100),
                                over25: Math.round(mk.over25 * 100),
                                xgHome: lh.toFixed(2),
                                xgAway: la.toFixed(2),
                                source: 'Dixon-Coles (Bzzorio xG)',
                                factors: [
                                    'xG 驱动的 Dixon-Coles 模型',
                                    '低比分修正 (ρ = -0.06)',
                                    `主队预期进球: ${lh.toFixed(2)}`,
                                    `客队预期进球: ${la.toFixed(2)}`
                                ],
                                analysis: '基于 Bzzorio 实时 xG，通过 Dixon-Coles 双泊松模型重构比分概率网格。'
                            };
                        } else {
                            // 回退到模型概率
                            prediction = {
                                homeWin: Math.round(p.prob_home * 100),
                                draw: Math.round(p.prob_draw * 100),
                                awayWin: Math.round(p.prob_away * 100),
                                score: p.score || '1-0',
                                xgHome: p.xg_home != null ? (+p.xg_home).toFixed(2) : null,
                                xgAway: p.xg_away != null ? (+p.xg_away).toFixed(2) : null,
                                source: 'Bzzorio Forecast',
                                factors: ['Bzzorio 解析式预测模型'],
                                analysis: '基于 Bzzorio 模型概率的直接输出。'
                            };
                        }
                    }
                } catch (e) {
                    // 该场比赛暂无预测数据，静默跳过
                }

                if (prediction) {
                    fdMatch.predictions = prediction;
                    enrichedCount++;
                    console.log(`      ✓ ${fdMatch.home} vs ${fdMatch.away} → ${prediction.score}`);
                }
            }

            console.log(`   ✅ 成功为 ${enrichedCount} 场比赛注入量化预测`);
        } catch (e) {
            console.warn(`   ⚠️ Bzzorio 拉取失败，已跳过 (不影响基础数据): ${e.message}`);
        }
    } else {
        console.log('ℹ️ 未配置 BZZOIRO_KEY，跳过量化预测');
    }

    // --- 5.4 写入 data.json ---
    const finalData = {
        updatedAt: new Date().toISOString(),
        season: SEASON || 'current',
        fixtures,
        standings
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(finalData, null, 2), 'utf8');
    console.log(`💾 已写入 ${DATA_FILE}`);
    console.log(`   📊 汇总: 赛程 ${fixtures.length} 场 · 积分榜 ${standings.length} 队 · 量化预测 ${enrichedCount} 场`);
}

main().catch(e => {
    console.error('❌ 更新失败:', e);
    process.exit(1);
});