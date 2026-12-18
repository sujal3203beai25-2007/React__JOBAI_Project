import { randomUUID } from "node:crypto";

export function createAssessmentSnapshot(topicId, topic, { questionIds = null, shuffle = true } = {}) {
  const selected = Array.isArray(questionIds) ? new Set(questionIds.map(String)) : null;
  let rows = topic.questions.map((question, index) => ({ question, index }))
    .filter(({ index }) => !selected || selected.has(`${topicId}-${index + 1}`));
  if (!rows.length) rows = topic.questions.map((question, index) => ({ question, index }));
  if (shuffle) rows = rows.sort(() => Math.random() - 0.5);
  return rows.map(({ question, index }) => ({
    id: `${topicId}-${index + 1}`,
    question: question.q,
    options: [...question.options],
    correctIndex: question.correct,
    explanation: question.explanation || `The correct option is “${question.options[question.correct]}”. This question tests the concept directly; review the definition and a practical example of this concept to reinforce why this option fits.`
  }));
}

export function publicAssessmentQuestions(snapshot) {
  return snapshot.map(({ id, question, options }) => ({ id, question, options }));
}

export function gradeAssessment(snapshot, answers = {}) {
  const safeAnswers = answers && typeof answers === "object" && !Array.isArray(answers) ? answers : {};
  const questions = snapshot.map((q) => {
    const raw = safeAnswers[q.id];
    const selectedIndex = Number.isInteger(raw) && raw >= 0 && raw < q.options.length ? raw : null;
    const correct = selectedIndex === q.correctIndex;
    return { ...q, selectedIndex, correct, status: selectedIndex === null ? "unanswered" : correct ? "correct" : "incorrect" };
  });
  const score = questions.filter((q) => q.correct).length;
  const total = questions.length;
  return {
    score, total, percentage: total ? Math.round(score / total * 100) : 0,
    correct: score,
    incorrect: questions.filter((q) => q.status === "incorrect").length,
    unanswered: questions.filter((q) => q.status === "unanswered").length,
    questions
  };
}

export function makeAttemptId() { return randomUUID(); }
