// Both providers and the practice page consume this version of the interview guide.
const fields = ["question", "answer", "resumeEvidence", "jobEvidence"];
export const questionList = {
  type: "array", minItems: 9, maxItems: 10,
  items: {
    type: "object", additionalProperties: false, required: fields,
    properties: Object.fromEntries(fields.map(key => [key, {type:"string"}]))
  }
};
const normalize = value => value.replace(/\s+/g," ").trim();
export function validGuide(doc, resume, job) {
  if (!doc || Object.keys(doc).length !== 1 || !Array.isArray(doc.questions) ||
      doc.questions.length < 9 || doc.questions.length > 10) return false;
  const seen = new Set(), answers = new Set();
  const profile = normalize(resume), posting = normalize(job);
  return doc.questions.every(item => {
    if (!item || Object.keys(item).length !== fields.length ||
        !fields.every(key => typeof item[key] === "string")) return false;
    const {question, answer, resumeEvidence, jobEvidence} = item;
    const signature = normalize(question).toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const response = normalize(answer).toLowerCase();
    if (signature.length < 10 || question.length > 500 || seen.has(signature) ||
        response.length < 30 || answer.length > 1800 || answers.has(response) ||
        !/\b(?:I|my|me)\b/i.test(answer)) return false;
    const grounded = (quote, source) => normalize(quote).length >= 8 &&
      quote.length <= 550 && source.includes(normalize(quote));
    if (!grounded(jobEvidence, posting)) return false;
    if (resumeEvidence ? !grounded(resumeEvidence, profile) :
        !/\bI(?: would| could|['\u2019]d)\b/i.test(answer)) return false;
    seen.add(signature);
    answers.add(response);
    return true;
  });
}
