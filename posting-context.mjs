// One limit for posting text passed between search, projects and the document tools.
export const POSTING_LIMIT=24000;

export function projectPosting(project) {
  const saved=project.posting || {};
  return {
    title:saved.title || project.title || "", company:saved.company || project.company || "",
    url:saved.url || project.postingUrl || "", description:saved.description || project.job || project.matchJob || "",
    seniority:saved.seniority || "",
  };
}
