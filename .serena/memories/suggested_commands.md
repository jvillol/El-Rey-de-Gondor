# Suggested Commands (Windows PowerShell 5.1)

- Serve locally (ES modules require HTTP, not `file://`): `python -m http.server 8000` (if Python installed) or VS Code Live Server.
- Search across files: `Select-String -Path "index.html","js\*.js" -Pattern "patron"` (PowerShell has no `grep`).
- Check git status / recent commits: `git status -s; git log -n 5 --oneline` (use `;`, not `&&`).
- Push every completed change to GitHub Pages: `git add index.html js/*.js styles.css; git commit -m "mensaje"; git push origin main`
