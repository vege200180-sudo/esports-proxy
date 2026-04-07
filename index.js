const express = require('express');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors({ origin: '*' }));
app.use(express.json());

// Demo data
const demoTeams = [
  { id: '4608', name: 'NAVI', rank: 1, country: 'UA', winRate: 70, points: 1000 },
  { id: '6667', name: 'FaZe Clan', rank: 2, country: 'EU', winRate: 65, points: 950 },
  { id: '5995', name: 'G2 Esports', rank: 3, country: 'EU', winRate: 74, points: 900 },
  { id: '9565', name: 'Vitality', rank: 4, country: 'FR', winRate: 58, points: 850 },
  { id: '7020', name: 'Team Spirit', rank: 5, country: 'RU', winRate: 80, points: 800 },
  { id: '4494', name: 'MOUZ', rank: 6, country: 'EU', winRate: 49, points: 750 }
];

// Routes
app.get('/', (req, res) => {
  res.json({ message: 'eSports Proxy API', version: '1.0.0' });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/api/hltv/rankings', (req, res) => {
  res.json({ teams: demoTeams, source: 'demo' });
});

app.get('/api/hltv/team/:id', (req, res) => {
  const team = demoTeams.find(t => t.id === req.params.id);
  res.json(team || demoTeams[0]);
});

app.get('/api/hltv/matches', (req, res) => {
  res.json({ matches: [], source: 'demo' });
});

app.get('/api/hltv/h2h/:t1/:t2', (req, res) => {
  res.json({ team1Id: req.params.t1, team2Id: req.params.t2, matches: [] });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

