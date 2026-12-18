import test from "node:test";
import assert from "node:assert/strict";
import { createAssessmentSnapshot, publicAssessmentQuestions, gradeAssessment } from "../server/assessment.js";

const topic = { questions: [
  { q: "Q1", options: ["A", "B"], correct: 1, explanation: "B is correct because it matches the rule." },
  { q: "Q2", options: ["C", "D"], correct: 0, explanation: "C is correct because it is the defined operation." }
]};

test("public assessment payload never exposes answer keys", () => {
  const snapshot = createAssessmentSnapshot("demo", topic, { shuffle: false });
  const publicQuestions = publicAssessmentQuestions(snapshot);
  assert.equal(publicQuestions.length, 2);
  assert.equal("correctIndex" in publicQuestions[0], false);
  assert.equal("explanation" in publicQuestions[0], false);
});

test("server grading counts correct, incorrect, and unanswered answers", () => {
  const snapshot = createAssessmentSnapshot("demo", topic, { shuffle: false });
  const result = gradeAssessment(snapshot, { "demo-1": 1, "demo-2": 1 });
  assert.equal(result.score, 1);
  assert.equal(result.total, 2);
  assert.equal(result.percentage, 50);
  assert.equal(result.correct, 1);
  assert.equal(result.incorrect, 1);
  assert.equal(result.unanswered, 0);
  assert.equal(result.questions[1].status, "incorrect");
});

test("invalid and omitted answer indexes are treated as unanswered", () => {
  const snapshot = createAssessmentSnapshot("demo", topic, { shuffle: false });
  const result = gradeAssessment(snapshot, { "demo-1": 99 });
  assert.equal(result.unanswered, 2);
  assert.equal(result.score, 0);
  assert.equal(result.questions[0].selectedIndex, null);
});

test("retry selection includes only requested questions", () => {
  const snapshot = createAssessmentSnapshot("demo", topic, { questionIds: ["demo-2"], shuffle: false });
  assert.deepEqual(snapshot.map(q => q.id), ["demo-2"]);
});
