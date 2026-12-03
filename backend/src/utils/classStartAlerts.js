// "Class started" alerts. When a teacher opens a class (or its scheduled time arrives), the students who have attended any
// of that teacher's classes before are told right away over their personal socket room (`user:<id>`), so they can join.
'use strict';

const { startsInFuture } = require('./classTiming');

const MAX_AUDIENCE = 2000;
const SCHEDULE_WINDOW_MS = 10 * 60 * 1000; // a scheduled class is announced for up to 10 minutes after its time
const announced = new Set();               // classroom ids already announced while live (so a rejoin does not alert again)

const forget = (classroomId) => announced.delete(classroomId);

// Everyone who joined one of this teacher's classes before, except the teacher.
async function audienceFor(prisma, classroom) {
  const rows = await prisma.classroomMember.findMany({
    where: { classroom: { hostId: classroom.hostId }, userId: { not: classroom.hostId } },
    select: { userId: true }, distinct: ['userId'], take: MAX_AUDIENCE,
  });
  return rows.map((r) => r.userId);
}

// Send the alert once per live class. Returns how many people were alerted.
async function announceStart(io, prisma, classroom, hostName) {
  if (!classroom || !classroom.active || announced.has(classroom.id) || startsInFuture(classroom)) return 0;
  announced.add(classroom.id);
  const ids = await audienceFor(prisma, classroom);
  const payload = { code: classroom.code, title: classroom.title, hostName: hostName || null, at: Date.now() };
  ids.forEach((id) => io.to(`user:${id}`).emit('class:started', payload));
  return ids.length;
}

// Scheduled classes whose time has just arrived (the host may not have opened them yet).
async function announceDue(io, prisma, logger) {
  const now = new Date();
  const due = await prisma.classroom.findMany({
    where: { active: true, scheduledAt: { lte: now, gt: new Date(now.getTime() - SCHEDULE_WINDOW_MS) } },
    include: { host: { select: { username: true } } },
    take: 100,
  });
  for (const c of due) {
    try { await announceStart(io, prisma, c, c.host?.username); } catch (err) { logger.warn(`class start alert failed: ${err.message}`); }
  }
}

module.exports = { announceStart, announceDue, audienceFor, forget };
