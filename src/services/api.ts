import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  SendOtpResponse,
  VerifyOtpResponse,
  CreatePatientResponse,
  Specialty,
  MedicalSystem,
  Doctor,
  Clinic,
  Pagination,
  HomeData,
  Appointment,
  Schedule,
  Patient,
  NextSession,
  FilterMetadata,
  AvailabilityOption,
  FilterGroup,
} from '../types/api.types';

export type {
  NextSession,
  FilterMetadata,
  AvailabilityOption,
  FilterGroup,
  SendOtpResponse,
  VerifyOtpResponse,
  CreatePatientResponse,
  Specialty,
  MedicalSystem,
  Doctor,
  Clinic,
  Pagination,
  HomeData,
  Appointment,
  Schedule,
  Patient,
};

// const baseURL = 'https://aptly-server.onrender.com/api'; // dev
// const baseURL = 'http://localhost:8000/api'; // dev
const baseURL = 'https://api.aptly.care/api'; // prod
export const IS_DEV = baseURL.includes('onrender.com');

// Phone numbers that receive OTP auto-fill even in production (bypassed numbers)
const BYPASS_PHONES = ['7736221905']; // add your test numbers here
export const isBypassPhone = (phone: string) =>
  IS_DEV || BYPASS_PHONES.includes(phone.replace(/\D/g, ''));

const api = axios.create({
  // baseURL: 'https://aptly-server.onrender.com/api', // dev
  baseURL: baseURL, // prod
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use(async config => {
  const token = await AsyncStorage.getItem('accessToken');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Called by AuthContext to keep tokens in sync after refresh
let onTokenRefreshed:
  | ((accessToken: string, refreshToken: string) => void)
  | null = null;
export const setTokenRefreshCallback = (cb: typeof onTokenRefreshed) => {
  onTokenRefreshed = cb;
};

// Called when refresh token is expired/invalid — app should force logout
let onSessionExpired: (() => void) | null = null;
export const setSessionExpiredCallback = (cb: () => void) => {
  onSessionExpired = cb;
};

// Queue for requests that arrive while a token refresh is in progress
let isRefreshing = false;
let refreshPromise: Promise<string> | null = null;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) reject(error);
    else resolve(token!);
  });
  failedQueue = [];
};

api.interceptors.response.use(
  response => response.data,
  async error => {
    const original = error.config;
    const status = error?.response?.status;

    // Treat 500 on the refresh-token endpoint as an auth failure
    if (status === 500 && original?.url?.includes('/auth/refresh-token')) {
      if (IS_DEV)
        console.log(
          '[Token] Refresh endpoint returned 500 — treating as expired',
        );
      processQueue(error, null);
      isRefreshing = false;
      return Promise.reject(error?.response?.data || error);
    }

    if (status === 401 && !original._retry) {
      if (IS_DEV) {
        AsyncStorage.multiGet(['accessToken', 'refreshToken']).then(
          ([[, at], [, rt]]) => {
            console.log(
              '[Token] Access token expired — current accessToken:',
              at,
            );
            console.log(
              '[Token] Access token expired — current refreshToken:',
              rt,
            );
          },
        );
      }

      original._retry = true;

      // If a refresh is already in flight, wait for it instead of starting a new one
      if (isRefreshing && refreshPromise) {
        return refreshPromise.then(token => {
          original.headers.Authorization = `Bearer ${token}`;
          return api(original);
        });
      }

      isRefreshing = true;

      refreshPromise = (async () => {
        const refreshToken = await AsyncStorage.getItem('refreshToken');

        if (!refreshToken) {
          if (IS_DEV)
            console.log('[Token] No refresh token found — cannot refresh');
          // Guest (never logged in): just fail this request. Only a real
          // session (one that had an access token) should force a logout.
          const accessToken = await AsyncStorage.getItem('accessToken');
          if (accessToken) onSessionExpired?.();
          throw error?.response?.data || error;
        }

        if (IS_DEV)
          console.log(
            '[Token] Calling refresh endpoint with refreshToken:',
            refreshToken,
          );

        const res = await axios.post(`${baseURL}/auth/refresh-token`, {
          refreshToken,
        });
        const { accessToken, refreshToken: newRefresh } = res.data.data;

        if (IS_DEV) {
          console.log('[Token] New accessToken:', accessToken);
          console.log('[Token] New refreshToken:', newRefresh);
        }

        await AsyncStorage.multiSet([
          ['accessToken', accessToken],
          ['refreshToken', newRefresh],
        ]);
        onTokenRefreshed?.(accessToken, newRefresh);
        processQueue(null, accessToken);
        return accessToken;
      })()
        .catch(refreshError => {
          processQueue(refreshError, null);
          onSessionExpired?.();
          throw refreshError;
        })
        .finally(() => {
          isRefreshing = false;
          refreshPromise = null;
        });

      try {
        const token = await refreshPromise;
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error?.response?.data || error);
  },
);

export default api;

// Auth
export const sendOtp = (phoneNumber: string): Promise<SendOtpResponse> =>
  api.post('/auth/send-otp', { phoneNumber });

export const verifyOtp = (
  phoneNumber: string,
  code: string,
): Promise<VerifyOtpResponse> =>
  api.post('/auth/verify-otp', { phoneNumber, code });

export const deleteAccount = (): Promise<{
  success: boolean;
  message: string;
}> => api.delete('/auth/account');

// Patients
export const createPatient = (
  name: string,
  gender: string,
  dateOfBirth: string,
): Promise<CreatePatientResponse> =>
  api.put('/patients/me', { name, gender, dateOfBirth });

export const addPatient = (
  name: string,
  phoneNumber: string,
  gender: string,
  dateOfBirth: string,
): Promise<{ success: boolean; data: Patient }> =>
  api.post('/patients', { name, phoneNumber, gender, dateOfBirth });

export const updatePatient = (
  patientId: string,
  name: string,
  gender: string,
  dateOfBirth: string,
): Promise<{ success: boolean; data: Patient }> =>
  api.patch(`/patients/${patientId}`, { name, gender, dateOfBirth });

export const deletePatient = (
  patientId: string,
): Promise<{ success: boolean; message: string }> =>
  api.delete(`/patients/${patientId}`);

export const getPatients = (): Promise<{ success: boolean; data: Patient[] }> =>
  api.get('/patients');

// specialties
export const getspecialties = (): Promise<{
  success: boolean;
  data: Specialty[];
}> => api.get('/metadata/specialties');

export const getDoctorSchedule = (
  id: string,
  date: string,
  medicalCenterId?: string,
): Promise<{ success: boolean; data: Schedule[]; isOnLeave?: boolean }> =>
  api.get(`/doctors/${id}/schedule`, {
    params: { date, ...(medicalCenterId ? { medicalCenterId } : {}) },
  });

export const getMedicalSystems = (): Promise<{
  success: boolean;
  data: MedicalSystem[];
}> => api.get('/metadata/medical-systems');

/** Shared query params for GET /doctors and GET /clinics. */
export type ListFilters = {
  specialtyId?: string;
  search?: string;
  latitude?: number;
  longitude?: number;
  radius?: number;
  medicalSystemId?: string;
  /** Match any of these (sent as a comma list). New backend only. */
  specialtyIds?: string[];
  medicalSystemIds?: string[];
  /** Keys from GET /metadata/filters, e.g. ['tomorrow', 'evening']. New backend only. */
  availability?: string[];
  /** Default (omitted) = availability ranking. New backend only. */
  sort?: 'distance' | 'name';
};

function appendListFilters(params: URLSearchParams, filters?: ListFilters) {
  if (!filters) return;
  Object.entries(filters).forEach(([k, v]) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) {
      if (v.length) params.append(k, v.join(','));
    } else {
      params.append(k, String(v));
    }
  });
}

/**
 * Availability filter options + groups (new backend only; 404 on the old one).
 * Order is the display order. No auth.
 */
export const getFilterMetadata = (): Promise<{
  success: boolean;
  data: FilterMetadata;
}> => api.get('/metadata/filters');

// Doctors
export const getDoctors = (
  page = 1,
  limit = 20,
  filters?: ListFilters,
): Promise<{ success: boolean; data: Doctor[]; pagination: Pagination }> => {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  appendListFilters(params, filters);
  return api.get(`/doctors?${params.toString()}`);
};

export const getDoctor = (
  id: string,
): Promise<{ success: boolean; data: Doctor }> => api.get(`/doctors/${id}`);

// Clinics
export const getClinics = (
  page = 1,
  limit = 20,
  filters?: ListFilters,
): Promise<{ success: boolean; data: Clinic[]; pagination: Pagination }> => {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  appendListFilters(params, filters);
  return api.get(`/clinics?${params.toString()}`);
};

export const getClinic = (
  id: string,
): Promise<{ success: boolean; data: Clinic }> => api.get(`/clinics/${id}`);

// Home
export const getHomeData = (
  latitude?: number,
  longitude?: number,
): Promise<{ success: boolean; data: HomeData }> =>
  api.get('/ui/home', { params: { latitude, longitude } });

export const searchLocations = (
  q: string,
): Promise<{
  success: boolean;
  data: {
    description: string;
    placeId: string;
    latitude: number;
    longitude: number;
    mainText: string;
    secondaryText: string;
    types: string[];
  }[];
}> => api.get(`/ui/locations?q=${encodeURIComponent(q)}`);

export const reverseGeocode = (
  latitude: number,
  longitude: number,
): Promise<{
  success: boolean;
  data: { address: string; name: string; placeId: string; types: string[] };
}> => api.get(`/ui/reverse-geocode`, { params: { latitude, longitude } });

export const searchAll = (
  q: string,
): Promise<{ success: boolean; data: (Doctor | Clinic)[] }> =>
  api.get(`/ui/search?q=${encodeURIComponent(q)}`);

// Appointments
export type AppointmentStatusFilter = 'pending' | 'completed' | 'cancelled';

export const getAppointments = (
  page = 1,
  limit = 20,
  status?: AppointmentStatusFilter,
): Promise<{
  success: boolean;
  data: Appointment[];
  pagination?: Pagination;
}> =>
  api.get('/appointments', {
    params: { page, limit, ...(status ? { status } : {}) },
  });

export const getAppointment = (
  id: string,
): Promise<{ success: boolean; data: Appointment }> =>
  api.get(`/appointments/${id}`);

export const createAppointment = (
  appointmentDate: string,
  doctorScheduleId: string,
  patientId: string,
): Promise<{ success: boolean; data: Appointment }> =>
  api.post('/appointments', { appointmentDate, doctorScheduleId, patientId });

export const cancelAppointment = (id: string): Promise<{ success: boolean }> =>
  api.patch(`/appointments/${id}/status`, { tokenStatus: 'cancelled' });

export type TrackData = {
  appointments: {
    id: string;
    tokenNumber: number;
    tokenStatus: string;
    createdAt: string;
    updatedAt: string;
    patient: {
      name: string;
      phoneNumber: string;
      gender: string;
      dateOfBirth: string;
    };
    doctor: { estimateConsultationTime: number };
  }[];
  activePauses: {
    id: string;
    date: string;
    startTime: string;
    stopTime: string;
    status: string;
    createdAt: string;
    updatedAt: string;
  }[];
};

export function trackAppointment(
  id: string,
  onData: (data: TrackData) => void,
  onError?: (err: unknown) => void,
): () => void {
  let es: any = null;
  // stop() can be called before the token is read; then never open the stream
  let closed = false;

  AsyncStorage.getItem('accessToken').then(token => {
    if (closed) return;
    const EventSource = require('react-native-sse').default;
    es = new EventSource(`${baseURL}/appointments/${id}/track`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    es.addEventListener('message', (e: any) => {
      if (IS_DEV) console.log('[SSE] message:', e.data);
      try {
        onData(JSON.parse(e.data));
      } catch {}
    });
    es.addEventListener('error', (e: any) => {
      if (IS_DEV) console.log('[SSE] error:', e);
      onError?.(e);
    });
  });

  return () => {
    closed = true;
    es?.close();
  };
}
