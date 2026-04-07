const express = require('express');
const cors = require('cors');
const axios = require('axios');
const cheerio = require('cheerio');

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS for all origins
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type']
}));

app.use(express.json());

// Cache
const cache = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

function getCached(key) {
  const item = cache.get(key);
  if (item && Date.now() - item.time < CACHE_TTL) {
    return item.data;
  }
  return null;
}

function setCached(key, data) {
  cache.set(key, { data, time: Date.now() });
}

// ==================== HLTV CS2 ====================

// Get rankings from HLTV
app.get('/api/hltv/rankings', async (req, res) => {
  try {
    const cached = getCached('hltv_rankings');
    if (cached) return res.json(cached);

    const response = await axios.get('https://www.hltv.org/ranking/teams', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 10000
    });

    const $ = cheerio.load(response.data);
    const teams = [];

    $('.ranked-team').each((i, el) => {
      const name = $(el).find('.name').text().trim();
      const rank = parseInt($(el).find('.position').text().trim()) || i + 1;
      const points = $(el).find('.points').text().trim();
      const logo = $(el).find('.team-logo img').attr('src');
      
      // Get team ID from more link
      const moreLink = $(el).find('.moreLink').attr('href');
      const teamId = moreLink ? moreLink.match(/\/team\/(\d+)/)?.[1] : null;

      if (name) {
        teams.push({
          id: teamId || `team_${i}`,
          name: name,
          rank: rank,
          points: points,
          logo: logo
        });
      }
    });

    const result = { teams, source: 'hltv', updated: new Date().toISOString() };
    setCached('hltv_rankings', result);
    res.json(result);

  } catch (error) {
    console.error('HLTV Rankings Error:', error.message);
    // Return demo data on error
    res.json({
      teams: getDemoTeams(),
      source: 'demo',
      error: error.message,
      updated: new Date().toISOString()
    });
  }
});

// Get team stats
app.get('/api/hltv/team/:id', async (req, res) => {
  try {
    const teamId = req.params.id;
    const cacheKey = `hltv_team_${teamId}`;
    const cached = getCached(cacheKey);
    if (cached) return res.json(cached);

    const response = await axios.get(`https://www.hltv.org/team/${teamId}/-`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 10000
    });

    const $ = cheerio.load(response.data);
    
    const name = $('.profile-team-name').text().trim() || 
                 $('.team-name').text().trim() ||
                 $('h1').text().trim();
    
    const country = $('.team-country .flag').attr('alt') || 
                    $('.team-country').text().trim();

    // Get stats
    const stats = {};
    $('.statistics .stats-row, .stats-container .stat').each((i, el) => {
      const label = $(el).find('.stats-label, .stat-label').text().trim();
      const value = $(el).find('.stats-value, .stat-value').text().trim();
      if (label && value) {
        stats[label] = value;
      }
    });

    // Get recent results
    const matches = [];
    $('.results-holder .result, .matches .match').each((i, el) => {
      if (i >= 10) return false;
      
      const opponent = $(el).find('.opponent, .team-name').text().trim();
      const result = $(el).find('.result-score, .score').text().trim();
      const map = $(el).find('.map, .map-name').text().trim();
      const event = $(el).find('.event, .event-name').text().trim();
      
      if (opponent) {
        const isWin = result.includes('W') || 
                     (result.includes('-') && parseInt(result.split('-')[0]) > parseInt(result.split('-')[1]));
        
        matches.push({
          opponent: opponent,
          result: result,
          map: map,
          event: event,
          win: isWin
        });
      }
    });

    const wins = matches.filter(m => m.win).length;
    const losses = matches.length - wins;
    const winRate = matches.length > 0 ? Math.round((wins / matches.length) * 100) : 50;

    const result = {
      id: teamId,
      name: name,
      country: country,
      winRate: winRate,
      wins: wins,
      losses: losses,
      matches: matches,
      stats: stats,
      source: 'hltv',
      updated: new Date().toISOString()
    };

    setCached(cacheKey, result);
    res.json(result);

  } catch (error) {
    console.error('HLTV Team Error:', error.message);
    res.json({
      ...getDemoTeamStats(req.params.id),
      source: 'demo',
      error: error.message
    });
  }
});

// Get upcoming matches
app.get('/api/hltv/matches', async (req, res) => {
  try {
    const cached = getCached('hltv_matches');
    if (cached) return res.json(cached);

    const response = await axios.get('https://www.hltv.org/matches', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 10000
    });

    const $ = cheerio.load(response.data);
    const matches = [];

    $('.match').each((i, el) => {
      const team1 = $(el).find('.team1 .team').text().trim();
      const team2 = $(el).find('.team2 .team').text().trim();
      const time = $(el).find('.time').text().trim();
      const event = $(el).find('.event').text().trim();
      const format = $(el).find('.map-text, .bestof').text().trim();
      const matchId = $(el).attr('data-zonedgrouping-entry-unix');

      if (team1 && team2) {
        matches.push({
          id: matchId || i,
          team1: team1,
          team2: team2,
          time: time,
          event: event,
          format: format || 'BO3',
          odds1: null,
          odds2: null
        });
      }
    });

    const result = { matches, source: 'hltv', updated: new Date().toISOString() };
    setCached('hltv_matches', result);
    res.json(result);

  } catch (error) {
    console.error('HLTV Matches Error:', error.message);
    res.json({
      matches: getDemoMatches(),
      source: 'demo',
      error: error.message
    });
  }
});

// Get H2H
app.get('/api/hltv/h2h/:team1/:team2', async (req, res) => {
  try {
    const { team1, team2 } = req.params;
    const cacheKey = `hltv_h2h_${team1}_${team2}`;
    const cached = getCached(cacheKey);
    if (cached) return res.json(cached);

    // Try to get from team page
    const response = await axios.get(`https://www.hltv.org/team/${team1}/-`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      },
      timeout: 10000
    });

    const $ = cheerio.load(response.data);
    const matches = [];
    let team1Wins = 0;
    let team2Wins = 0;

    $('.results-holder .result, .matches .match').each((i, el) => {
      const opponent = $(el).find('.opponent, .team-name').text().trim();
      
      if (opponent.toLowerCase().includes(team2.toLowerCase()) || 
          team2.toLowerCase().includes(opponent.toLowerCase())) {
        
        const result = $(el).find('.result-score, .score').text().trim();
        const map = $(el).find('.map, .map-name').text().trim();
        const event = $(el).find('.event, .event-name').text().trim();
        const date = $(el).find('.date').text().trim();

        const isWin = result.includes('W') || 
                     (result.includes('-') && parseInt(result.split('-')[0]) > parseInt(result.split('-')[1]));
        
        if (isWin) team1Wins++;
        else team2Wins++;

        matches.push({
          date: date || 'Unknown',
          event: event,
          result: result,
          map: map,
          winner: isWin ? team1 : team2
        });
      }
    });

    const result = {
      team1Id: team1,
      team2Id: team2,
      team1Wins: team1Wins,
      team2Wins: team2Wins,
      matches: matches.slice(0, 10),
      source: 'hltv',
      updated: new Date().toISOString()
    };

    setCached(cacheKey, result);
    res.json(result);

  } catch (error) {
    console.error('HLTV H2H Error:', error.message);
    res.json(getDemoH2H(req.params.team1, req.params.team2));
  }
});

// ==================== OPENDOTA ====================

// Get Dota 2 teams
app.get('/api/dota/teams', async (req, res) => {
  try {
    const cached = getCached('dota_teams');
    if (cached) return res.json(cached);

    const response = await axios.get('https://api.opendota.com/api/teams', {
      timeout: 10000
    });

    // Get top teams by rating
    const teams = response.data
      .filter(t => t.rating > 0)
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 20)
      .map(t => ({
        id: t.team_id,
        name: t.name,
        tag: t.tag,
        rating: t.rating,
        wins: t.wins,
        losses: t.losses
      }));

    const result = { teams, source: 'opendota', updated: new Date().toISOString() };
    setCached('dota_teams', result);
    res.json(result);

  } catch (error) {
    console.error('OpenDota Teams Error:', error.message);
    res.json({
      teams: getDemoDotaTeams(),
      source: 'demo',
      error: error.message
    });
  }
});

// Get Dota team stats
app.get('/api/dota/team/:id', async (req, res) => {
  try {
    const teamId = req.params.id;
    const cacheKey = `dota_team_${teamId}`;
    const cached = getCached(cacheKey);
    if (cached) return res.json(cached);

    const [teamRes, playersRes, matchesRes] = await Promise.all([
      axios.get(`https://api.opendota.com/api/teams/${teamId}`, { timeout: 10000 }),
      axios.get(`https://api.opendota.com/api/teams/${teamId}/players`, { timeout: 10000 }),
      axios.get(`https://api.opendota.com/api/teams/${teamId}/matches`, { timeout: 10000 })
    ]);

    const team = teamRes.data;
    const players = playersRes.data.slice(0, 5);
    const matches = matchesRes.data.slice(0, 10);

    const wins = matches.filter(m => m.radiant_win === (m.radiant === true)).length;
    const losses = matches.length - wins;
    const winRate = matches.length > 0 ? Math.round((wins / matches.length) * 100) : 50;

    const result = {
      id: teamId,
      name: team.name,
      tag: team.tag,
      rating: team.rating,
      wins: wins,
      losses: losses,
      winRate: winRate,
      players: players.map(p => ({
        name: p.name,
        games: p.games_played,
        winRate: p.win_count / p.games_played * 100
      })),
      recentMatches: matches.map(m => ({
        id: m.match_id,
        duration: m.duration,
        startTime: m.start_time,
        win: m.radiant_win === (m.radiant === true),
        opposingTeam: m.opposing_team_name
      })),
      source: 'opendota',
      updated: new Date().toISOString()
    };

    setCached(cacheKey, result);
    res.json(result);

  } catch (error) {
    console.error('OpenDota Team Error:', error.message);
    res.json({
      ...getDemoDotaTeamStats(req.params.id),
      source: 'demo',
      error: error.message
    });
  }
});

// ==================== DEMO DATA ====================

function getDemoTeams() {
  return [
    { id: '4608', name: 'NAVI', rank: 1, points: '1000' },
    { id: '6667', name: 'FaZe Clan', rank: 2, points: '950' },
    { id: '5995', name: 'G2 Esports', rank: 3, points: '900' },
    { id: '9565', name: 'Vitality', rank: 4, points: '850' },
    { id: '7020', name: 'Team Spirit', rank: 5, points: '800' },
    { id: '4494', name: 'MOUZ', rank: 6, points: '750' },
    { id: '5378', name: 'Virtus.pro', rank: 7, points: '700' },
    { id: '6619', name: 'FURIA', rank: 8, points: '650' }
  ];
}

function getDemoTeamStats(teamId) {
  const teams = {
    '4608': { name: 'NAVI', country: 'UA', winRate: 70, wins: 45, losses: 20 },
    '6667': { name: 'FaZe Clan', country: 'EU', winRate: 65, wins: 42, losses: 23 },
    '5995': { name: 'G2 Esports', country: 'EU', winRate: 74, wins: 48, losses: 17 },
    '9565': { name: 'Vitality', country: 'FR', winRate: 58, wins: 38, losses: 27 },
    '7020': { name: 'Team Spirit', country: 'RU', winRate: 80, wins: 52, losses: 13 },
    '4494': { name: 'MOUZ', country: 'EU', winRate: 49, wins: 32, losses: 33 }
  };
  
  const team = teams[teamId] || { name: 'Unknown', country: 'Unknown', winRate: 50, wins: 0, losses: 0 };
  
  return {
    id: teamId,
    ...team,
    matches: [
      { opponent: 'FaZe', result: '2-1', map: 'Mirage', win: true },
      { opponent: 'G2', result: '1-2', map: 'Inferno', win: false },
      { opponent: 'Spirit', result: '2-0', map: 'Nuke', win: true }
    ],
    stats: { 'Maps played': '65', 'K/D Ratio': '1.12' }
  };
}

function getDemoMatches() {
  return [
    { id: 1, team1: 'NAVI', team2: 'FaZe Clan', time: '19:00', event: 'BLAST Premier', format: 'BO3' },
    { id: 2, team1: 'G2 Esports', team2: 'Vitality', time: '21:30', event: 'IEM Katowice', format: 'BO3' },
    { id: 3, team1: 'Team Spirit', team2: 'MOUZ', time: '17:00', event: 'PGL Major', format: 'BO1' }
  ];
}

function getDemoH2H(team1, team2) {
  return {
    team1Id: team1,
    team2Id: team2,
    team1Wins: 5,
    team2Wins: 3,
    matches: [
      { date: '2024-01-10', event: 'BLAST', result: '2-1', map: 'Mirage', winner: team1 },
      { date: '2023-12-15', event: 'IEM', result: '2-0', map: 'Inferno', winner: team2 }
    ],
    source: 'demo'
  };
}

function getDemoDotaTeams() {
  return [
    { id: 1, name: 'Team Spirit', rating: 1850, wins: 100, losses: 30 },
    { id: 2, name: 'Team Falcons', rating: 1820, wins: 95, losses: 35 },
    { id: 3, name: 'Xtreme Gaming', rating: 1780, wins: 90, losses: 40 }
  ];
}

function getDemoDotaTeamStats(teamId) {
  return {
    id: teamId,
    name: 'Team Spirit',
    rating: 1850,
    winRate: 78,
    players: [],
    recentMatches: []
  };
}

// ==================== ROOT ====================

app.get('/', (req, res) => {
  res.json({
    message: 'eSports Data Proxy API',
    version: '1.0.0',
    endpoints: {
      hltv: {
        rankings: '/api/hltv/rankings',
        team: '/api/hltv/team/:id',
        matches: '/api/hltv/matches',
        h2h: '/api/hltv/h2h/:team1/:team2'
      },
      dota: {
        teams: '/api/dota/teams',
        team: '/api/dota/team/:id'
      }
    },
    status: 'running'
  });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`Proxy server running on port ${PORT}`);
  console.log(`HLTV Rankings: http://localhost:${PORT}/api/hltv/rankings`);
  console.log(`HLTV Matches: http://localhost:${PORT}/api/hltv/matches`);
});
