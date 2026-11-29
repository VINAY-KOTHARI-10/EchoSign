// Usage: node scripts/seed-staff.js <admin-email>
// Makes the given account an ADMIN, adds three teachers and a few students (with a little practice, class and chat history so
// the dashboards are not empty), and prints each new account's password ONCE. Passwords are random and are not stored anywhere
// except as a bcrypt hash in the database. Safe to run twice: accounts that already exist are left as they are.
'use strict';
require('dotenv').config();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { withRetry } = require('../e2e/retry');
const prisma = withRetry(require('../src/config/postgres').prisma);

const makePassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const pw = Array.from(crypto.randomBytes(12), (b) => chars[b % chars.length]).join('');
  return /[A-Za-z]/.test(pw) && /\d/.test(pw) ? pw : makePassword();
};
const pick = (list) => list[crypto.randomInt(list.length)];
const between = (a, b) => a + crypto.randomInt(b - a + 1);

const TEACHERS = [
  { username: 'Maya Rao', email: 'maya.rao@echosign.test', teaches: ['en', 'es'], bio: 'English and Spanish teacher. I love slow, clear conversation practice.' },
  { username: 'Daniel Ortiz', email: 'daniel.ortiz@echosign.test', teaches: ['es', 'fr'], bio: 'Spanish and French. Pronunciation drills and everyday phrases.' },
  { username: 'Aiko Tanaka', email: 'aiko.tanaka@echosign.test', teaches: ['ja', 'en'], bio: 'Japanese and English. Beginners are very welcome.' },
];
const STUDENTS = [
  { username: 'Asha Verma', email: 'asha.verma@echosign.test', learns: ['es'] },
  { username: 'Ben Carter', email: 'ben.carter@echosign.test', learns: ['en', 'fr'] },
  { username: 'Chloe Martin', email: 'chloe.martin@echosign.test', learns: ['fr'] },
  { username: 'Dev Patel', email: 'dev.patel@echosign.test', learns: ['ja'] },
  { username: 'Elena Rossi', email: 'elena.rossi@echosign.test', learns: ['es', 'ja'] },
  { username: 'Farid Khan', email: 'farid.khan@echosign.test', learns: ['en'] },
];
const ROOM = { en: 'english', es: 'spanish', fr: 'french', ja: 'japanese' };
const LESSONS = [
  ['Greetings and introductions', ['Hello, my name is Maya.', 'Nice to meet you.', 'Where are you from?', 'Let us practise introducing ourselves.', 'Say it slowly and clearly.', 'Very good, now repeat it once more.']],
  ['Ordering food and drink', ['Today we practise ordering at a cafe.', 'Can I have a coffee, please?', 'How much is that?', 'Listen to the question first.', 'Now answer with a full sentence.', 'Well done everyone.']],
  ['Asking for directions', ['Excuse me, where is the station?', 'Turn left at the corner.', 'It is next to the bank.', 'Repeat the directions after me.', 'Let us do it again with a partner.', 'Great work today.']],
];

(async () => {
  const adminEmail = String(process.argv[2] || '').trim().toLowerCase();
  if (!adminEmail) { console.error('Usage: node scripts/seed-staff.js <admin-email>'); process.exit(1); }
  const out = [];

  // 1. the admin
  const me = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!me) { console.error(`No account with ${adminEmail}. Register it on the site first, then run this again.`); process.exit(1); }
  if (me.role !== 'ADMIN') {
    await prisma.user.update({ where: { id: me.id }, data: { role: 'ADMIN' } });
    await prisma.auditLog.create({ data: { actorId: me.id, actorName: me.username, action: 'user.role_change', targetType: 'user', targetId: me.id, meta: { email: me.email, from: me.role, to: 'ADMIN' } } });
    console.log(`${adminEmail} is now an ADMIN`);
  } else console.log(`${adminEmail} was already an ADMIN`);

  // 2. people
  const create = async (p, role, extraProfile) => {
    const found = await prisma.user.findUnique({ where: { email: p.email } });
    if (found) return { user: found, password: null };
    const password = makePassword();
    const user = await prisma.user.create({
      data: { email: p.email, username: p.username, passwordHash: await bcrypt.hash(password, 12), role, emailVerified: true, profile: { create: { nativeLanguage: 'en', ...extraProfile } } },
    });
    return { user, password };
  };
  const teachers = [];
  for (const t of TEACHERS) {
    const r = await create(t, 'TEACHER', { teachingLanguages: t.teaches, targetLanguages: [], bio: t.bio });
    teachers.push({ ...t, ...r });
    out.push(['Teacher', t.username, t.email, r.password]);
  }
  const students = [];
  for (const s of STUDENTS) {
    const r = await create(s, 'USER', { targetLanguages: s.learns });
    students.push({ ...s, ...r });
    out.push(['Student', s.username, s.email, r.password]);
  }

  // 3. a little history, only for accounts created now (so a second run adds nothing)
  for (const s of students.filter((x) => x.password)) {
    const n = between(4, 8); let minutes = 0; let sum = 0;
    for (let i = 0; i < n; i += 1) {
      const language = pick(s.learns); const duration = between(120, 600); const attempted = between(6, 14); const correct = between(Math.ceil(attempted * 0.5), attempted);
      const accuracy = Math.round((correct / attempted) * 100);
      await prisma.practiceSession.create({ data: { userId: s.user.id, language, duration, accuracy, wordsAttempted: attempted, wordsCorrect: correct, createdAt: new Date(Date.now() - between(0, 20) * 86400000 - between(0, 20) * 3600000) } });
      minutes += Math.round(duration / 60); sum += accuracy;
    }
    await prisma.userProfile.update({ where: { userId: s.user.id }, data: { totalSessions: n, totalMinutes: minutes, avgAccuracy: Math.round(sum / n), streak: between(1, 6), lastActiveAt: new Date(Date.now() - between(0, 3) * 86400000) } });
  }
  for (const [i, t] of teachers.filter((x) => x.password).entries()) {
    const [title, lines] = LESSONS[i % LESSONS.length];
    const code = `${t.username.split(' ')[0].slice(0, 3).toUpperCase()}${between(100, 999)}`;
    const ended = new Date(Date.now() - (i + 1) * 86400000);
    const room = await prisma.classroom.create({ data: { code, title, hostId: t.user.id, active: false, endedAt: ended, language: t.teaches[0], keywords: [] } });
    for (const [k, text] of lines.entries()) await prisma.caption.create({ data: { classroomId: room.id, speakerId: t.user.id, speakerName: t.username, source: 'SPEECH', text, createdAt: new Date(ended.getTime() - 3600000 + k * 60000) } });
    for (const s of students.filter((x) => x.learns.some((l) => t.teaches.includes(l)))) {
      await prisma.classroomMember.create({ data: { classroomId: room.id, userId: s.user.id, username: s.username, joins: 1, totalSeconds: between(900, 3000), lastLeftAt: ended } }).catch(() => {});
    }
    for (const lang of t.teaches) {
      await prisma.chatMessage.create({ data: { userId: t.user.id, roomId: ROOM[lang] || `lang-${lang}`, content: `Welcome to the ${lang === 'en' ? 'English' : lang === 'es' ? 'Spanish' : lang === 'fr' ? 'French' : 'Japanese'} room! Ask me anything about the lessons.` } });
    }
  }
  for (const s of students.filter((x) => x.password).slice(0, 3)) {
    await prisma.chatMessage.create({ data: { userId: s.user.id, roomId: 'global', content: `Hi everyone, I am ${s.username.split(' ')[0]}. Happy to practise together!` } });
  }

  console.log('\nNew accounts (passwords are shown only now; the site stores only a hash):');
  for (const [role, name, email, pw] of out) console.log(`${role.padEnd(8)} ${name.padEnd(14)} ${email.padEnd(28)} ${pw || '(already existed, unchanged)'}`);
  await prisma.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
