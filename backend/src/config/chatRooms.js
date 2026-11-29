// src/config/chatRooms.js
// Community chat rooms: one General room, plus one room for every language that is switched on (the Languages admin page
// controls the list). Add a language and its room appears; switch it off and the room is hidden (its messages are kept).
// Sockets and the REST API both refuse any room that is not listed here, so nobody can invent a room name and read or write
// somewhere they should not.
'use strict';

const { prisma } = require('./postgres');
const { activeLanguages } = require('./languages');

// The four rooms that existed before languages could be added keep their old ids, so their messages stay where they were.
const LEGACY = { en: 'english', es: 'spanish', fr: 'french', ja: 'japanese' };
const roomIdFor = (code) => LEGACY[code] || `lang-${code}`;

const roomsFor = (languages) => [
  { id: 'global', code: null, label: 'General', desc: 'Everyone is welcome' },
  ...languages.map((l) => ({ id: roomIdFor(l.code), code: l.code, label: `${l.name} learners`, desc: `${l.name} practice` })),
];

async function chatRooms() {
  return roomsFor(await activeLanguages(prisma));
}

async function isChatRoom(id) {
  return typeof id === 'string' && (await chatRooms()).some((r) => r.id === id);
}

// Who may use a room. Everyone may use General. Students and admins may use every language room. A teacher only gets the
// rooms of the languages they teach (set in their profile), so each language's room has its own teachers and learners.
const visibleTo = (rooms, user, teaching) => (user?.role === 'TEACHER' ? rooms.filter((r) => !r.code || (teaching || []).includes(r.code)) : rooms);

async function canAccessRoom(user, id) {
  if (typeof id !== 'string') return false;
  const room = (await chatRooms()).find((r) => r.id === id);
  if (!room) return false;
  if (!room.code || user?.role !== 'TEACHER') return true;
  const profile = await prisma.userProfile.findUnique({ where: { userId: user.id }, select: { teachingLanguages: true } });
  return (profile?.teachingLanguages || []).includes(room.code);
}

module.exports = { chatRooms, isChatRoom, canAccessRoom, visibleTo, roomIdFor, roomsFor };
