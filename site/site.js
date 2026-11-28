// Points the download button at the current APK and shows its version and size.
;(() => {
  const apk = window.SP_APK || {}
  const link = document.getElementById('apk-link')
  const meta = document.getElementById('apk-meta')
  if (apk.file && link) link.href = apk.file
  if (meta && apk.version && apk.version !== 'dev') meta.textContent = `v${apk.version}${apk.sizeMb ? ` · ${apk.sizeMb} MB` : ''} · Android 7+`
})()
