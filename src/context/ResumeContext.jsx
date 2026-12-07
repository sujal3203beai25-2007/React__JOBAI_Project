import { createContext, useContext, useState, useEffect, useCallback } from "react";
import { useToast } from "./ToastContext";
import { useAuth } from "./AuthContext";
import { api } from "../services/api";
import { analyzeResumeText } from "../utils/resumeParser";

const ResumeContext = createContext();

const ANALYSIS_KEY = "jobai-analysis";
const BUILDER_KEY = "jobai-builder";

const SAMPLE_RESUME_TEXT = `Sujal Gupta
sujal@example.com | +91 98765 43210 | Chandigarh, India

PROFESSIONAL SUMMARY
Passionate Computer Science student focused on Full Stack Web Development, Java, Python, JavaScript, HTML, CSS, SQL, Git, and React.js.

EDUCATION
B.Tech in Computer Science & Engineering (2022 - 2026)

TECHNICAL SKILLS
Java, Python, JavaScript, React.js, HTML, CSS, SQL, Git, REST APIs

WORK EXPERIENCE
Software Development Intern at Tech Solutions (May 2024 - July 2024)
- Developed and maintained responsive React components.

KEY PROJECTS
AI Resume Analyzer & Job Matcher (React.js, Vite, CSS3)
- Engineered an ATS evaluation tool analyzing keyword density, structure, and job compatibility.

CERTIFICATIONS
Full Stack Web Development Certification, Java SE 11 Developer Course`;

const DEMO_EMAIL = "sujal@example.com";

const DEMO_BUILDER = {
  name: "Sujal Gupta",
  email: "sujal@example.com",
  phone: "+91 98765 43210",
  location: "Chandigarh, India",
  role: "Full Stack Developer",
  summary: "Passionate Computer Science student with hands-on experience in modern JavaScript, React.js, and Java backend development. Dedicated to crafting responsive, high-performance web applications.",
  skills: "Java, Python, JavaScript, React.js, HTML5, CSS3, SQL, Git, REST APIs",
  experience: "Software Development Intern • Tech Solutions (May 2024 - July 2024)\n- Designed and implemented 4 reusable React components improving page speed by 25%.\n- Collaborated with senior engineers to integrate RESTful backend microservices.",
  education: "B.Tech in Computer Science & Engineering (2022 - 2026)\nCGPA: 8.8 / 10 • Key Coursework: Data Structures, DBMS, Web Engineering, OOP",
  projects: "AI Resume Analyzer & Job Matcher (React.js, Vite, CSS3)\n- Engineered an ATS evaluation tool analyzing keyword density, structure, and job compatibility.\n- Built responsive dashboard with real-time score rings and database-backed persistence."
};

const blankBuilder = (user, goal) => ({
  name: user?.name || "",
  email: user?.email || "",
  phone: "",
  location: "",
  role: goal || "",
  summary: "",
  skills: "",
  experience: "",
  education: "",
  projects: ""
});

const readCache = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

/**
 * Resume Analysis & Builder Context (database-backed)
 * Syllabus Concept: Context API, async/await, persistent state, data aggregation
 *
 * Every analysis is stored as a new row in `resume_analyses` (full history with scores),
 * and the Resume Builder form is stored in `resume_builder`.
 */
export function ResumeProvider({ children }) {
  const { showToast } = useToast();
  const { user, careerGoal } = useAuth();
  const userId = user?.id ?? null;
  const userEmail = user?.email;

  const [analysis, setAnalysis] = useState(() => readCache(ANALYSIS_KEY));
  const [builderData, setBuilderData] = useState(() => readCache(BUILDER_KEY) || {});
  const [history, setHistory] = useState([]);

  const refreshHistory = useCallback(async () => {
    try {
      const { items } = await api.get("/resume/history");
      setHistory(items);
    } catch (e) {
      console.warn("Could not load resume history:", e.message);
    }
  }, []);

  // Hydrate from the database when the signed-in user changes
  useEffect(() => {
    if (!userId) {
      setAnalysis(null);
      setHistory([]);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [{ analysis: a }, { builder: b }, { items }] = await Promise.all([
          api.get("/resume/analysis"),
          api.get("/resume/builder"),
          api.get("/resume/history")
        ]);
        if (cancelled) return;
        const isDemo = userEmail === DEMO_EMAIL;

        // First visit of the demo account: seed a sample analysis so every screen has data
        let current = a;
        let hist = items;
        if (!current && items.length === 0 && isDemo) {
          const sample = analyzeResumeText(SAMPLE_RESUME_TEXT, "Sujal_Gupta_Resume.pdf");
          const { dbId } = await api.post("/resume/analysis", { analysis: sample });
          current = { ...sample, dbId };
          hist = (await api.get("/resume/history")).items;
        }
        if (current && !current.checklist) {
          current = { ...current, checklist: analyzeResumeText(current.text || SAMPLE_RESUME_TEXT, current.fileName || "resume.txt").checklist };
        }
        setAnalysis(current || null);
        setHistory(hist);

        if (b) {
          setBuilderData(b);
        } else {
          const initial = isDemo ? DEMO_BUILDER : blankBuilder(user, careerGoal);
          setBuilderData(initial);
          api.put("/resume/builder", { builder: initial }).catch(() => {});
        }
      } catch (e) {
        if (!cancelled) console.warn("Could not load resume data:", e.message);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  // Fast first-paint cache
  useEffect(() => {
    try {
      if (analysis) localStorage.setItem(ANALYSIS_KEY, JSON.stringify(analysis));
      else localStorage.removeItem(ANALYSIS_KEY);
    } catch { /* ignore */ }
  }, [analysis]);

  useEffect(() => {
    try { localStorage.setItem(BUILDER_KEY, JSON.stringify(builderData)); } catch { /* ignore */ }
  }, [builderData]);

  const updateAnalysis = useCallback(async (newAnalysis) => {
    setAnalysis(newAnalysis);
    showToast(`Resume parsed successfully! Score: ${newAnalysis.resumeScore}/100`, "success");
    try {
      const { dbId } = await api.post("/resume/analysis", { analysis: newAnalysis });
      setAnalysis((prev) => (prev === newAnalysis ? { ...newAnalysis, dbId } : prev));
      refreshHistory();
    } catch (e) {
      showToast(`Saved locally only: ${e.message}`, "warning");
    }
  }, [showToast, refreshHistory]);

  const resetAnalysis = useCallback(() => {
    setAnalysis(null);
    showToast("Resume analysis reset.", "info");
    api.del("/resume/analysis").then(refreshHistory).catch((e) => console.warn(e.message));
  }, [showToast, refreshHistory]);

  const restoreAnalysis = useCallback(async (id) => {
    try {
      const { analysis: restored } = await api.post(`/resume/history/${id}/restore`);
      setAnalysis(restored);
      refreshHistory();
      showToast("Previous resume analysis restored.", "success");
    } catch (e) {
      showToast(e.message, "error");
    }
  }, [refreshHistory, showToast]);

  const deleteHistoryItem = useCallback(async (id) => {
    try {
      await api.del(`/resume/history/${id}`);
      setHistory((prev) => prev.filter((h) => h.id !== id));
      setAnalysis((prev) => (prev?.dbId === id ? null : prev));
      showToast("Analysis removed from history.", "info");
    } catch (e) {
      showToast(e.message, "error");
    }
  }, [showToast]);

  const updateBuilderData = useCallback((updates) => {
    const merged = { ...builderData, ...updates };
    setBuilderData(merged);
    showToast("Resume preview updated.", "success");
    api.put("/resume/builder", { builder: merged }).catch((e) => showToast(`Could not save resume: ${e.message}`, "error"));
  }, [builderData, showToast]);

  return (
    <ResumeContext.Provider
      value={{
        analysis,
        updateAnalysis,
        resetAnalysis,
        history,
        restoreAnalysis,
        deleteHistoryItem,
        builderData,
        updateBuilderData
      }}
    >
      {children}
    </ResumeContext.Provider>
  );
}

export function useResume() {
  const context = useContext(ResumeContext);
  if (!context) {
    throw new Error("useResume must be used within a ResumeProvider");
  }
  return context;
}
