export function cvUpload(id, {label="Upload your résumé",required=false,remove=false}={}) {
  return `<div class="cv-upload" data-cv-upload>
    <input id="${id}" type="file" accept=".pdf,.docx,.txt" aria-label="${label}" aria-describedby="${id}-hint"${required?' required':''}>
    <label class="cv-upload-target" for="${id}"><strong>${label}</strong><span>Drop a file here or choose a file</span></label>
    <small id="${id}-hint">PDF, DOCX or TXT · Up to 5 MB</small>
    <div class="cv-upload-selected"${remove?' id="file-chip"':''} hidden><span data-cv-name></span><button type="button" data-cv-replace>Replace</button>${remove?'<button type="button" id="file-clear">Remove</button>':''}</div>
    <p class="cv-upload-status" role="status"></p>
  </div>`;
}
