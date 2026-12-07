import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { initialJobs } from "../data/jobsData";
import { useToast } from "./ToastContext";
import { useAuth } from "./AuthContext";
import { api } from "../services/api";
import { formatDate } from "../utils/formatters";

const JobContext = createContext();

const SAVED_KEY = "jobai-saved";
const APPS_KEY = "jobai-apps";

const readCache = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

/**
 * Job Catalog & Application Tracking Context (database-backed)
 * Syllabus Concept: Context API, CRUD, Array immutability, async/await, optimistic UI updates
 *
 * Source of truth = SQLite tables `jobs`, `saved_jobs`, `applications`.
 * The UI updates instantly (optimistic) and the change is written to the database in the background;
 * localStorage only acts as a fast first-paint cache.
 */
export function JobProvider({ children }) {
  const { showToast } = useToast();
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [jobs, setJobs] = useState(initialJobs);
  const [savedJobIds, setSavedJobIds] = useState(() => readCache(SAVED_KEY));
  const [applications, setApplications] = useState(() => readCache(APPS_KEY));
  const [dataLoading, setDataLoading] = useState(false);

  const loadUserData = useCallback(async () => {
    const [jobsRes, savedRes, appsRes] = await Promise.all([
      api.get("/jobs?pageSize=50"),
      api.get("/saved-jobs"),
      api.get("/applications")
    ]);
    setJobs(jobsRes.items);
    setSavedJobIds(savedRes.jobIds);
    setApplications(appsRes.items);
  }, []);

  // Hydrate from the database whenever the signed-in user changes
  useEffect(() => {
    if (!userId) {
      setSavedJobIds([]);
      setApplications([]);
      return;
    }
    let cancelled = false;
    setDataLoading(true);
    loadUserData()
      .catch((e) => !cancelled && console.warn("Could not load data from database:", e.message))
      .finally(() => !cancelled && setDataLoading(false));
    return () => { cancelled = true; };
  }, [userId, loadUserData]);

  // Cache for instant first paint on next visit
  useEffect(() => {
    try { localStorage.setItem(SAVED_KEY, JSON.stringify(savedJobIds)); } catch { /* ignore */ }
  }, [savedJobIds]);
  useEffect(() => {
    try { localStorage.setItem(APPS_KEY, JSON.stringify(applications)); } catch { /* ignore */ }
  }, [applications]);

  // If a write fails, roll the UI back to what the database actually holds
  const recover = useCallback((e) => {
    showToast(e.message || "Could not save to the database.", "error");
    loadUserData().catch(() => {});
  }, [showToast, loadUserData]);

  const toggleSaveJob = useCallback((id) => {
    const numId = Number(id);
    const isAlreadySaved = savedJobIds.includes(numId);
    setSavedJobIds((prev) => (isAlreadySaved ? prev.filter((x) => x !== numId) : [...prev, numId]));
    showToast(isAlreadySaved ? "Removed from saved jobs" : "Job bookmarked to saved jobs", "success");
    const call = isAlreadySaved ? api.del(`/saved-jobs/${numId}`) : api.put(`/saved-jobs/${numId}`);
    call.catch(recover);
  }, [savedJobIds, showToast, recover]);

  const isJobSaved = useCallback((id) => savedJobIds.includes(Number(id)), [savedJobIds]);

  // CRUD: Create Application
  const addApplication = useCallback((app) => {
    const newApp = {
      id: `app-${Date.now()}`,
      company: app.company || "Company",
      role: app.role || "Software Role",
      loc: app.loc || "Remote",
      status: app.status || "Applied",
      date: app.date || formatDate(new Date()),
      notes: app.notes || ""
    };
    setApplications((prev) => [newApp, ...prev]);
    showToast(`Application for ${newApp.role} at ${newApp.company} added!`, "success");
    api.post("/applications", newApp).catch(recover);
  }, [showToast, recover]);

  // CRUD: Update Application (by unique ID or index)
  const updateApplication = useCallback((idOrIndex, updatedFields) => {
    const target = typeof idOrIndex === "string" ? applications.find((a) => a.id === idOrIndex) : applications[idOrIndex];
    if (!target) return;
    setApplications((prev) => prev.map((a) => (a.id === target.id ? { ...a, ...updatedFields } : a)));
    showToast("Application status updated.", "info");
    api.patch(`/applications/${encodeURIComponent(target.id)}`, updatedFields).catch(recover);
  }, [applications, showToast, recover]);

  // CRUD: Delete Application (by unique ID or index)
  const removeApplication = useCallback((idOrIndex) => {
    const target = typeof idOrIndex === "string" ? applications.find((a) => a.id === idOrIndex) : applications[idOrIndex];
    if (!target) return;
    setApplications((prev) => prev.filter((a) => a.id !== target.id));
    showToast(`Removed application for ${target.company || "job"}.`, "info");
    api.del(`/applications/${encodeURIComponent(target.id)}`).catch(recover);
  }, [applications, showToast, recover]);

  // One-click apply from Job Card or Modal
  const applyToJob = useCallback((job) => {
    const alreadyApplied = applications.some(
      (a) => a.company.toLowerCase() === job.company.toLowerCase() && a.role.toLowerCase() === job.title.toLowerCase()
    );

    if (alreadyApplied) {
      showToast(`You have already applied for ${job.title} at ${job.company}.`, "warning");
      return;
    }

    addApplication({
      company: job.company,
      role: job.title,
      loc: job.loc,
      status: "Applied",
      date: formatDate(new Date()),
      notes: `Applied through JobAI. Initial Match Score: ${job.match}%`
    });
  }, [applications, addApplication, showToast]);

  return (
    <JobContext.Provider
      value={{
        jobs,
        savedJobIds,
        savedJobs: jobs.filter((j) => savedJobIds.includes(j.id)),
        applications,
        dataLoading,
        toggleSaveJob,
        isJobSaved,
        addApplication,
        updateApplication,
        removeApplication,
        applyToJob
      }}
    >
      {children}
    </JobContext.Provider>
  );
}

export function useJobs() {
  const context = useContext(JobContext);
  if (!context) {
    throw new Error("useJobs must be used within a JobProvider");
  }
  return context;
}
