export interface SendOtpResponse {
  success: boolean;
  message: string;
  data: {
    expiresAt: string;
    resendWaitTime: number;
    code: number;
  };
}

export interface VerifyOtpResponse {
  success: boolean;
  verified: boolean;
  message: string;
  data: {
    accessToken: string;
    refreshToken: string;
    user: {
      id: string;
      name: string | null;
      phoneNumber: string;
      emailAddress: string;
      createdAt: string;
      updatedAt: string;
    };
    patient: {
      id: string;
      name: string;
      referenceId: string;
      phoneNumber: string;
      gender: string;
      dateOfBirth: string;
      createdAt: string;
      updatedAt: string;
      deletedAt: string | null;
    } | null;
  };
}

export interface CreatePatientResponse {
  success: boolean;
  message: string;
  data: {
    id: string;
    name: string;
    referenceId: string;
    phoneNumber: string;
    gender: string;
    dateOfBirth: string;
    createdAt: string;
    updatedAt: string;
    deletedAt: null | string;
  };
}

export interface Specialty {
  id: string;
  name: string;
  description: string;
  icon: string;
  createdAt: string;
  updatedAt: string;
}

/** Backend-computed session state. `ended` = clinic pressed Stop for today. */
export type SessionStatus = 'live' | 'not_started' | 'upcoming' | 'ended';

/** Set on doctor / medical-center objects when a session already ended today. */
export interface TodayEndedSession {
  scheduleId: string;
  startTime: string;
  stopTime: string;
  closedAt: string;
}

export interface Schedule {
  id: string;
  dayOfWeek: string;
  startTime: string;
  stopTime: string;
  tokenLimit: number;
  createdAt: string;
  updatedAt: string;
  remainingTokenCount?: number;
  isLive?: boolean;
  isOnLeave?: boolean;
  sessionStatus?: SessionStatus;
  /** YYYY-MM-DD date of this session occurrence (on nextSchedule). */
  nextDate?: string;
}

export interface MedicalCenter {
  id: string;
  name: string;
  type: string;
  phoneNumber: string;
  emailAddress: string;
  latitude: number;
  longitude: number;
  address: string;
  district: string;
  state: string;
  country: string;
  about: string;
  alternatePhoneNumber: string;
  websiteUrl: string;
  profilePicture: string;
  createdAt: string;
  updatedAt: string;
  schedules?: Schedule[];
  nextSchedule?: Schedule;
  todayEndedSession?: TodayEndedSession | null;
}

export interface MedicalSystem {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface Doctor {
  id: string;
  name: string;
  phoneNumber: string;
  emailAddress: string;
  yearsOfExperience: number;
  advanceBookingLimit: number;
  estimateConsultationTime: number;
  latitude: number;
  longitude: number;
  address: string;
  district: string;
  state: string;
  country: string;
  about: string;
  consultationFee: number;
  profilePicture: string;
  createdAt: string;
  updatedAt: string;
  specialties: Specialty[];
  medicalCenters: MedicalCenter[];
  medicalSystem: MedicalSystem;
  qualifications: {id: string; name: string; createdAt: string; updatedAt: string}[];
  nextSchedule?: Schedule;
  todayEndedSession?: TodayEndedSession | null;
  isOnLeave?: boolean;
  /**
   * Best session in the next 14 days across all the doctor's clinics (list endpoints).
   * null = nothing upcoming. undefined = older backend that doesn't send it.
   */
  nextSession?: NextSession | null;
}

/** Ranked next session returned on /doctors and /clinics list items. */
export interface NextSession {
  /** On doctor items: the clinic of this session (also first in medicalCenters). */
  medicalCenterId?: string;
  /** On clinic items: the doctor with the best session at this clinic. */
  doctorId?: string;
  scheduleId: string;
  /** YYYY-MM-DD (IST) */
  nextDate: string;
  startTime: string;
  stopTime: string;
  sessionStatus: 'live' | 'not_started' | 'upcoming';
  remainingTokenCount?: number;
}

export interface Clinic {
  id: string;
  name: string;
  type: string;
  phoneNumber: string;
  emailAddress: string;
  latitude: number;
  longitude: number;
  address: string;
  district: string;
  state: string;
  country: string;
  about: string;
  alternatePhoneNumber: string;
  websiteUrl: string;
  profilePicture: string;
  createdAt: string;
  updatedAt: string;
  specialties: Specialty[];
  medicalSystem: MedicalSystem;
  doctors: Doctor[];
  nextSession?: NextSession | null;
  /** Clinic never closes (beds / emergency). Badge only; booking is unaffected. Optional for older backends. */
  isOpen24Hours?: boolean;
  /** Only returned by GET /clinics/:id. Ordered. */
  images?: ClinicImage[];
  /** Clinic logo. null = no logo; missing on older backends (treat as null). */
  logo?: ClinicLogo | null;
}

export interface ClinicLogo {
  /** Full logo, uncropped, long side max 1024px. */
  url: string;
  /** Always 256x256 PNG, whole logo fitted inside on a transparent background. */
  thumbnailUrl: string;
  /** Size of `url`, for the aspect ratio. */
  width: number;
  height: number;
  updatedAt: string;
}

export interface ClinicImage {
  id: string;
  /** Full image, max 1600px on the long side. */
  url: string;
  /** ~400px. */
  thumbnailUrl: string;
}

export interface Pagination {
  totalItems: number;
  totalPages: number;
  currentPage: number;
  limit: number;
  hasNextPage: boolean;
}

export interface HomeData {
  specialties: Specialty[];
  doctors: Doctor[];
  totalDoctorCount: number;
  topClinics: (Clinic & { distanceInMeters?: number })[];
  appointments: Appointment[];
}

export interface Patient {
  id: string;
  name: string;
  referenceId: string;
  phoneNumber: string;
  gender: string;
  dateOfBirth: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: null | string;
}

export interface Appointment {
  id: string;
  referenceId: string;
  tokenNumber: number;
  appointmentDate: string;
  tokenStatus: string;
  creatorRole: string;
  cancellerRole: string;
  createdAt: string;
  updatedAt: string;
  doctor: Doctor;
  patient: Patient;
  creator: {id: string; name: string; phoneNumber: string; emailAddress: string; createdAt: string; updatedAt: string};
  canceller: {id: string; name: string; phoneNumber: string; emailAddress: string; createdAt: string; updatedAt: string} | null;
  schedule: {
    id: string;
    dayOfWeek: string;
    startTime: string;
    stopTime: string;
    tokenLimit: number;
    createdAt: string;
    updatedAt: string;
    isLive?: boolean;
    sessionStatus?: SessionStatus;
  };
  medicalCenter: MedicalCenter;
  activePauses: {
    id: string;
    date: string;
    startTime: string;
    stopTime: string;
    status: string;
    createdAt: string;
    updatedAt: string;
  }[];
}

/** One Availability filter option from GET /metadata/filters. */
export interface AvailabilityOption {
  /** Sent back as-is in `availability=`. */
  key: string;
  label: string;
  description?: string;
  group?: string;
}

export interface FilterGroup {
  key: string;
  label: string;
}

export interface FilterMetadata {
  availability: AvailabilityOption[];
  availabilityGroups: FilterGroup[];
}
