// One teacher, one class at a time. A class is "ongoing" while it is active and its start time (if any) has arrived.
// Classes have no end time, so scheduled classes each take a fixed slot and two of a teacher's slots may not overlap.
'use strict';

const { AppError } = require('../middleware/errorMiddleware');

const SLOT_MS = 60 * 60 * 1000;

const slotsOverlap = (a, b) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) < SLOT_MS;
const fmt = (d) => new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';

// The teacher's other class that is ongoing right now, if any.
const findOngoing = (prisma, hostId, excludeId) => prisma.classroom.findFirst({
  where: {
    hostId, active: true, ...(excludeId ? { id: { not: excludeId } } : {}),
    OR: [{ scheduledAt: null }, { scheduledAt: { lte: new Date() } }],
  },
  select: { id: true, code: true, title: true },
});

// Another of the teacher's scheduled classes whose slot overlaps this time, if any.
const findOverlap = (prisma, hostId, when, excludeId) => prisma.classroom.findFirst({
  where: {
    hostId, active: true, ...(excludeId ? { id: { not: excludeId } } : {}),
    scheduledAt: { gt: new Date(new Date(when).getTime() - SLOT_MS), lt: new Date(new Date(when).getTime() + SLOT_MS) },
  },
  select: { id: true, code: true, title: true, scheduledAt: true },
});

// Throws a 409 when starting `when` (null or a past time means "now") would clash with another of the teacher's classes.
async function assertNoConflict(prisma, hostId, when, excludeId) {
  const future = when && new Date(when).getTime() > Date.now();
  if (future) {
    const clash = await findOverlap(prisma, hostId, when, excludeId);
    if (clash) throw new AppError(`You already have "${clash.title}" scheduled at ${fmt(clash.scheduledAt)}. Classes need at least 60 minutes between start times.`, 409, 'SCHEDULE_CONFLICT');
    return;
  }
  const live = await findOngoing(prisma, hostId, excludeId);
  if (live) throw new AppError(`"${live.title}" is still ongoing. End it before starting another class.`, 409, 'CLASS_ONGOING');
}

module.exports = { assertNoConflict, findOngoing, findOverlap, slotsOverlap, SLOT_MS };
