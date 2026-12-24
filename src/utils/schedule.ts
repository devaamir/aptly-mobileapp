import type { Doctor, MedicalCenter, Schedule, SessionStatus } from '../types/api.types';
import { getDistance } from './getDistance';

const WEEK_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function to12h(t: string) {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m || 0).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Parse "YYYY-MM-DD" as a local date (avoids UTC shift from `new Date(str)`). */
function parseLocalDate(s: string): Date | null {
  const [y, mo, d] = s.split('T')[0].split('-').map(Number);
  if (!y || !mo || !d) return null;
  return new Date(y, mo - 1, d);
}

/** Resolve the date a schedule occurs on: backend `nextDate`, else next matching weekday. */
export function getScheduleDate(schedule: Schedule): Date {
  const parsed = schedule.nextDate ? parseLocalDate(schedule.nextDate) : null;
  if (parsed) return parsed;
  const today = startOfDay(new Date());
  const idx = WEEK_DAYS.indexOf(schedule.dayOfWeek?.toLowerCase());
  if (idx < 0) return today;
  const diff = (idx - today.getDay() + 7) % 7;
  today.setDate(today.getDate() + diff);
  return today;
}

/** "Today" / "Tomorrow" / "Sat, 5 Dec" */
export function formatDayLabel(date: Date): string {
  const diff = Math.round((startOfDay(date).getTime() - startOfDay(new Date()).getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' });
  const month = date.toLocaleDateString('en-US', { month: 'short' });
  return `${weekday}, ${date.getDate()} ${month}`;
}

/** "Tomorrow, 5:00 PM – 9:00 PM" */
export function formatSessionLabel(schedule: Schedule): string {
  return `${formatDayLabel(getScheduleDate(schedule))}, ${to12h(schedule.startTime)} – ${to12h(schedule.stopTime)}`;
}

/**
 * Session status for a schedule. Prefers backend `sessionStatus`; falls back to
 * the legacy isLive + clock-window heuristic for older backends.
 */
/** True once the session's start time has passed on its own date (today, or an earlier date). */
export function isPastSessionStart(schedule: Pick<Schedule, 'startTime'> & Partial<Schedule>): boolean {
  const date = schedule.nextDate ? parseLocalDate(schedule.nextDate) : null;
  const day = date ?? startOfDay(new Date());
  const [h, m] = (schedule.startTime ?? '').split(':').map(Number);
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h || 0, m || 0);
  return Date.now() >= start.getTime();
}

export function resolveSessionStatus(schedule?: Schedule): SessionStatus | undefined {
  if (!schedule) return undefined;
  // The backend sends 'not_started' for every session today that hasn't started,
  // even before its start time. Before the start time it is simply bookable.
  if (schedule.sessionStatus === 'not_started') {
    return isPastSessionStart(schedule) ? 'not_started' : 'upcoming';
  }
  if (schedule.sessionStatus) return schedule.sessionStatus;
  if (schedule.isLive === true) return 'live';
  const isToday = WEEK_DAYS[new Date().getDay()] === schedule.dayOfWeek?.toLowerCase();
  if (!isToday) return 'upcoming';
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = schedule.startTime.split(':').map(Number);
  const [eh, em] = schedule.stopTime.split(':').map(Number);
  return nowMins >= sh * 60 + sm && nowMins <= eh * 60 + em ? 'not_started' : 'upcoming';
}

/** Older backend: clinic's nextSchedule, else doctor's, else today's / first weekly schedule. */
function legacyCardSchedule(doctor: Doctor, clinic?: MedicalCenter): Schedule | undefined {
  if (clinic?.nextSchedule) return clinic.nextSchedule;
  if (doctor.nextSchedule) return doctor.nextSchedule;
  const all = (doctor.medicalCenters ?? []).flatMap(mc => mc.schedules ?? []);
  const today = WEEK_DAYS[new Date().getDay()];
  return all.find(s => s.dayOfWeek?.toLowerCase() === today) ?? all[0];
}

/**
 * Pick what a doctor card should show: the clinic and session from the backend's
 * ranked `nextSession`. Falls back to medicalCenters[0].nextSchedule only when the
 * backend doesn't send `nextSession` at all (older API).
 */
export function getDoctorCardSession(doctor: Doctor): {
  clinic?: MedicalCenter;
  schedule?: Schedule;
} {
  const centers = doctor.medicalCenters ?? [];
  const ns = doctor.nextSession;

  if (ns === undefined) {
    return { clinic: centers[0], schedule: legacyCardSchedule(doctor, centers[0]) };
  }
  if (ns === null) {
    return { clinic: centers[0], schedule: undefined };
  }

  const clinic = centers.find(c => c.id === ns.medicalCenterId) ?? centers[0];
  const date = parseLocalDate(ns.nextDate);
  const schedule: Schedule = {
    id: ns.scheduleId,
    dayOfWeek: date ? WEEK_DAYS[date.getDay()] : '',
    startTime: ns.startTime,
    stopTime: ns.stopTime,
    nextDate: ns.nextDate,
    sessionStatus: ns.sessionStatus,
    remainingTokenCount: ns.remainingTokenCount,
    tokenLimit: 0,
    createdAt: '',
    updatedAt: '',
  };
  return { clinic, schedule };
}

export type DoctorDayGroup = { title: string; doctors: Doctor[] };

/**
 * A clinic's doctors grouped by the day of their next session there: today,
 * tomorrow, later days, then doctors with nothing to book (no session, or on
 * leave today). Earliest session first within each group; empty groups are dropped.
 */
export function groupDoctorsByDay(doctors: Doctor[]): DoctorDayGroup[] {
  const today = startOfDay(new Date()).getTime();
  const groups: DoctorDayGroup[] = [
    { title: 'Available today', doctors: [] },
    { title: 'Available tomorrow', doctors: [] },
    { title: 'Available later', doctors: [] },
    { title: 'Not available now', doctors: [] },
  ];
  doctors
    .map(doctor => {
      const s = doctor.nextSchedule;
      if (!s) return { doctor, days: Infinity, time: '' };
      const days = Math.max(0, Math.round((getScheduleDate(s).getTime() - today) / 86400000));
      return {
        doctor,
        days: doctor.isOnLeave && days === 0 ? Infinity : days,
        time: `${s.startTime} ${s.stopTime}`,
      };
    })
    .sort((a, b) => (a.days === b.days ? a.time.localeCompare(b.time) : a.days < b.days ? -1 : 1))
    .forEach(({ doctor, days }) => {
      groups[days === Infinity ? 3 : Math.min(days, 2)].doctors.push(doctor);
    });
  return groups.filter(g => g.doctors.length > 0);
}

type LatLng = { latitude: number; longitude: number } | null | undefined;

/**
 * Everything a DoctorCard needs about the doctor's "best" clinic + session,
 * plus the clinicId to pass to BookAppointment.
 */
export function getDoctorCardProps(
  doctor: Doctor,
  location: LatLng,
) {
  const { clinic, schedule } = getDoctorCardSession(doctor);
  return {
    clinic,
    clinicId: clinic?.id,
    hospital: clinic?.name ?? '',
    nextSchedule: schedule,
    todayEndedSession: clinic?.todayEndedSession ?? doctor.todayEndedSession ?? null,
    isOnLeave: doctor.isOnLeave === true,
    distance:
      location && clinic
        ? getDistance(location.latitude, location.longitude, clinic.latitude, clinic.longitude)
        : undefined,
  };
}
