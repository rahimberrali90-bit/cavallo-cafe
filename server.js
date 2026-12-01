const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(__dirname));

const DB_FILE = path.join(__dirname, 'database.json');

const CAFE = {
  name: 'CAVALLO CAFE',
  location: 'أمام الجامعة',
  stampsRequired: 6,
  reward: 'قهوة أو مشروب مجاني',
  geofenceRadius: 150,
  geofenceMessage: 'قريب من CAVALLO قدام الجامعة؟ مرّ علينا وكمّل أختامك'
};

function loadPasses() {
  const map = new Map();
  if (fs.existsSync(DB_FILE)) {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const list = JSON.parse(raw || '[]');
    for (const item of list) {
      map.set(item.id, item);
    }
  } else {
    map.set('CAV-1048', {
      id: 'CAV-1048',
      customerName: 'زبون الجامعة',
      phone: '',
      stamps: 3,
      stampsRequired: CAFE.stampsRequired,
      rewardReady: false
    });
    savePasses(map);
  }
  return map;
}

function savePasses(map) {
  const list = Array.from(map.values());
  fs.writeFileSync(DB_FILE, JSON.stringify(list, null, 2), 'utf8');
}

const passes = loadPasses();

app.get('/api/pass/:id', (req, res) => {
  const pass = passes.get(req.params.id);
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  res.json({ cafe: CAFE, pass });
});

app.post('/api/pass/create', (req, res) => {
  const { customerName, phone } = req.body || {};
  const id = `CAV-${Math.floor(1000 + Math.random() * 9000)}`;
  const newPass = {
    id,
    customerName: (customerName && customerName.trim()) || 'زبون جديد',
    phone: (phone && phone.trim()) || '',
    stamps: 0,
    stampsRequired: CAFE.stampsRequired,
    rewardReady: false
  };
  passes.set(id, newPass);
  savePasses(passes);
  res.status(201).json({ cafe: CAFE, pass: newPass });
});

app.post('/api/pass/:id/stamp', (req, res) => {
  const pass = passes.get(req.params.id);
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  if (pass.rewardReady) {
    return res.status(400).json({ error: 'المكافأة جاهزة للاستبدال، اضغط استبدال أولاً.' });
  }
  pass.stamps += 1;
  if (pass.stamps >= CAFE.stampsRequired) {
    pass.stamps = CAFE.stampsRequired;
    pass.rewardReady = true;
  }
  savePasses(passes);
  res.json({ cafe: CAFE, pass });
});

app.post('/api/pass/:id/redeem', (req, res) => {
  const pass = passes.get(req.params.id);
  if (!pass) return res.status(404).json({ error: 'البطاقة غير موجودة' });
  if (!pass.rewardReady) {
    return res.status(400).json({ error: 'لم تكتمل 6 أختام بعد.' });
  }
  pass.stamps = 0;
  pass.rewardReady = false;
  savePasses(passes);
  res.json({ cafe: CAFE, pass });
});

app.listen(3000, () => {
  console.log('CAVALLO CAFE server running on http://localhost:3000');
});