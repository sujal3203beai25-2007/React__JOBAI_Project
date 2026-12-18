import React, { useEffect, useMemo, useState } from "react";
import { api } from "../services/api";
import { useToast } from "../context/ToastContext";
import confetti from "canvas-confetti";
import { ArrowLeft, Award, RotateCcw, CheckCircle2, XCircle, History, BookOpen, Clock3, Filter, Bookmark, Flag } from "lucide-react";

export default function SkillAssessment() {
  const { showToast } = useToast();
  const [topics, setTopics] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [active, setActive] = useState(null);
  const [answers, setAnswers] = useState({});
  const [questionIndex, setQuestionIndex] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [reviewFilter, setReviewFilter] = useState("all");
  const [bookmarks, setBookmarks] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const refreshHistory = async () => {
    const { items = [] } = await api.get("/skill-attempts");
    setAttempts(items);
  };

  useEffect(() => {
    let live = true;
    Promise.all([api.get("/assessments/topics"), api.get("/skill-attempts")])
      .then(([topicData, historyData]) => {
        if (!live) return;
        setTopics(topicData.topics || []);
        setAttempts(historyData.items || []);
      })
      .catch((error) => showToast(`Could not load assessments: ${error.message}`, "error"));
    return () => { live = false; };
  }, []);

  const startAssessment = async (topicId, questionIds = null) => {
    try {
      const payload = await api.post("/assessments/start", { topicId, questionIds, shuffle: true });
      setActive({ ...payload.topic, attemptId: payload.attemptId, questions: payload.questions });
      setAnswers({});
      setQuestionIndex(0);
      setStartedAt(Date.now());
      setResult(null);
      setReviewFilter("all");
      setShowHistory(false);
    } catch (error) { showToast(`Could not start assessment: ${error.message}`, "error"); }
  };

  const submitAssessment = async () => {
    if (!active || submitting) return;
    setSubmitting(true);
    try {
      const durationSeconds = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
      const { result: graded } = await api.post(`/assessments/${active.attemptId}/submit`, { answers, durationSeconds });
      setResult(graded);
      await refreshHistory();
      if (graded.percentage >= 80) confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      showToast("Assessment submitted and graded by the server.", "success");
    } catch (error) { showToast(`Submission failed: ${error.message}`, "error"); }
    finally { setSubmitting(false); }
  };

  const openReview = async (attemptId) => {
    try {
      const { result: saved } = await api.get(`/assessments/${attemptId}`);
      setResult(saved);
      setActive({ id: saved.topicId, name: saved.topicName, attemptId: saved.attemptId, questions: saved.questions });
      setReviewFilter("all");
      setShowHistory(false);
    } catch (error) { showToast(`Could not open review: ${error.message}`, "error"); }
  };

  const filteredQuestions = useMemo(() => {
    if (!result) return [];
    return result.questions.filter((q) => reviewFilter === "all" || q.status === reviewFilter || (reviewFilter === "bookmarked" && bookmarks.includes(q.id)));
  }, [result, reviewFilter, bookmarks]);

  const toggleBookmark = (id) => setBookmarks((old) => old.includes(id) ? old.filter((x) => x !== id) : [...old, id]);

  if (result) {
    return <div className="skill-assessment-page">
      <div className="page-head"><div><h1>Assessment Results</h1><p>Review every response and understand what to improve.</p></div>
        <button className="btn outline" onClick={() => { setResult(null); setActive(null); }}><ArrowLeft size={14}/> Skill Library</button></div>
      <div className="grid four" style={{ marginBottom: 20 }}>
        {[['Score', `${result.score}/${result.total}`], ['Percentage', `${result.percentage}%`], ['Correct / Incorrect', `${result.correct} / ${result.incorrect}`], ['Time taken', `${Math.floor((result.durationSeconds || 0) / 60)}m ${(result.durationSeconds || 0) % 60}s`]].map(([label, value]) => <div className="card" key={label}><small style={{color:'var(--text-muted)'}}>{label}</small><h2 style={{margin:'8px 0 0'}}>{value}</h2></div>)}
      </div>
      <div className="card" style={{marginBottom:18}}>
        <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><div><h2 style={{margin:'0 0 4px'}}>{result.topicName}</h2><p style={{margin:0,color:'var(--text-muted)'}}>{result.passed ? 'Passing score achieved (70% or higher).' : 'Below the 70% passing threshold. Review the explanations and retry.'}</p></div><div style={{fontSize:28,fontWeight:800,color:result.passed?'var(--success)':'var(--danger)'}}>{result.percentage}%</div></div>
      </div>
      <div className="card">
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap',marginBottom:16}}><h3 style={{margin:0}}><BookOpen size={18} style={{verticalAlign:'middle',marginRight:8}}/>Answer review</h3>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{[['all','All'],['correct','Correct'],['incorrect','Incorrect'],['unanswered','Unanswered'],['bookmarked','Bookmarked']].map(([key,label])=><button key={key} className={`btn ${reviewFilter===key?'primary':'outline'}`} onClick={()=>setReviewFilter(key)}>{label}</button>)}</div>
        </div>
        <div style={{display:'grid',gap:14}}>{filteredQuestions.map((q,i)=><article key={q.id} style={{padding:16,borderRadius:12,background:'var(--bg-app)',border:`1px solid ${q.status==='correct'?'rgba(16,185,129,.35)':q.status==='incorrect'?'rgba(239,68,68,.35)':'var(--border-card)'}`}}>
          <div style={{display:'flex',justifyContent:'space-between',gap:10,alignItems:'flex-start'}}><div style={{display:'flex',gap:8,alignItems:'center'}}>{q.status==='correct'?<CheckCircle2 color="var(--success)"/>:q.status==='incorrect'?<XCircle color="var(--danger)"/>:<Clock3 color="var(--text-muted)"/>}<strong>Question {i+1}: {q.question}</strong></div><button className="btn outline" title="Bookmark question" onClick={()=>toggleBookmark(q.id)}><Bookmark size={14} fill={bookmarks.includes(q.id)?'currentColor':'none'}/></button></div>
          <div style={{display:'grid',gap:7,marginTop:12}}>{q.options.map((option,index)=>{const selected=index===q.selectedIndex;const correct=index===q.correctIndex;return <div key={index} style={{padding:'9px 12px',borderRadius:8,border:`1px solid ${correct?'var(--success)':selected?'var(--danger)':'var(--border-card)'}`,background:correct?'rgba(16,185,129,.08)':selected?'rgba(239,68,68,.07)':'transparent'}}><span style={{fontWeight:700,marginRight:8}}>{String.fromCharCode(65+index)}.</span>{option}{correct?' — Correct answer':selected?' — Your answer':''}</div>;})}</div>
          <div style={{marginTop:12,fontSize:13,color:'var(--text-muted)'}}><strong>Your response:</strong> {q.selectedIndex===null?'Not answered':q.options[q.selectedIndex]}<br/><strong>Correct answer:</strong> {q.correctAnswer}<br/><strong>Explanation:</strong> {q.explanation}</div>
        </article>)}</div>
        {filteredQuestions.length===0&&<p style={{color:'var(--text-muted)'}}>No questions match this filter.</p>}
        <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:20}}><button className="btn primary" onClick={()=>startAssessment(result.topicId,result.questions.filter(q=>q.status==='incorrect').map(q=>q.id))} disabled={result.incorrect===0}><RotateCcw size={14}/> Retry incorrect ({result.incorrect})</button><button className="btn outline" onClick={()=>startAssessment(result.topicId)}><RotateCcw size={14}/> Retake full assessment</button><button className="btn outline" onClick={()=>{setResult(null);setActive(null);setShowHistory(true);}}><History size={14}/> Assessment history</button></div>
      </div>
    </div>;
  }

  if (active) {
    const q = active.questions[questionIndex];
    const answeredCount = Object.keys(answers).length;
    return <div className="skill-assessment-page"><div className="page-head"><div><h1>{active.name} Assessment</h1><p>Question {questionIndex+1} of {active.questions.length}. Your answers are graded on the server.</p></div><button className="btn outline" onClick={()=>{setActive(null);setAnswers({});}}>Exit</button></div>
      <div className="grid two" style={{alignItems:'start'}}><section className="card"><div className="progress" style={{height:9,marginBottom:18}}><i style={{width:`${((questionIndex+1)/active.questions.length)*100}%`}}/></div><span className="eyebrow">Question {questionIndex+1}</span><h2 style={{fontSize:20,margin:'12px 0 20px'}}>{q.question}</h2><div style={{display:'grid',gap:10}}>{q.options.map((option,index)=><button key={index} type="button" className={`answer ${answers[q.id]===index?'selected':''}`} onClick={()=>setAnswers(old=>({...old,[q.id]:index}))}><strong style={{marginRight:10}}>{String.fromCharCode(65+index)}.</strong>{option}</button>)}</div><div style={{display:'flex',justifyContent:'space-between',gap:10,marginTop:22}}><button className="btn outline" disabled={questionIndex===0} onClick={()=>setQuestionIndex(i=>i-1)}><ArrowLeft size={14}/> Previous</button>{questionIndex<active.questions.length-1?<button className="btn primary" onClick={()=>setQuestionIndex(i=>i+1)}>Next question →</button>:<button className="btn primary" disabled={submitting} onClick={submitAssessment}>{submitting?'Grading…':'Submit assessment'}</button>}</div></section>
      <aside className="card"><h3>Assessment progress</h3><p style={{color:'var(--text-muted)',fontSize:13}}>You can move between questions. Unanswered questions are recorded as unanswered when you submit.</p><h2>{answeredCount}/{active.questions.length} answered</h2><div style={{display:'grid',gridTemplateColumns:'repeat(5,1fr)',gap:8}}>{active.questions.map((item,index)=><button key={item.id} className={`btn ${index===questionIndex?'primary':'outline'}`} onClick={()=>setQuestionIndex(index)}>{index+1}</button>)}</div><div style={{marginTop:20}}><button className="btn primary" block disabled={submitting} onClick={submitAssessment}>{submitting?'Grading…':'Submit now'}</button></div></aside></div>
    </div>;
  }

  return <div className="skill-assessment-page"><div className="page-head"><div><h1>Technical Skill Assessments</h1><p>Test your skills, review every answer, and track improvement over time.</p></div><button className="btn outline" onClick={()=>setShowHistory(v=>!v)}><History size={14}/> {showHistory?'Hide history':'Assessment history'}</button></div>
    {showHistory&&<div className="card" style={{marginBottom:18}}><h3>Previous attempts</h3>{attempts.length===0?<p style={{color:'var(--text-muted)'}}>No completed attempts yet.</p>:<div style={{display:'grid',gap:8}}>{attempts.map(a=><button key={a.id} className="btn outline" style={{justifyContent:'space-between'}} onClick={()=>openReview(a.id)}><span>{a.topicName} · {a.score}/{a.total}</span><strong>{a.percentage}%</strong></button>)}</div>}</div>}
    <div className="grid three">{topics.map(topic=>{const previous=attempts.filter(a=>a.topicId===topic.id);const best=previous.length?Math.max(...previous.map(a=>a.percentage)):null;return <button key={topic.id} className="topic-card" onClick={()=>startAssessment(topic.id)} style={{textAlign:'left',cursor:'pointer'}}><div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}><span className="chip" style={{color:topic.color}}>{topic.badge}</span><span className="chip">{topic.difficulty}</span></div><h3>{topic.name}</h3><p>{topic.subtitle}</p><div style={{borderTop:'1px solid var(--border-card)',paddingTop:10,marginTop:10,fontSize:13,color:'var(--text-muted)'}}>{best===null?'Not attempted':`Best score: ${best}%`} · {topic.questionCount} questions</div></button>;})}</div>
  </div>;
}
