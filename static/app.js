const app = document.querySelector("#app");
const loading = document.querySelector("#loading");
const tokenKey = "moviehub_token";
let allMovies = [];
let sessionKey = localStorage.getMovieHubKey || (localStorage.setItem("moviehub_session", crypto.randomUUID()), localStorage.getItem("moviehub_session"));

function escapeHtml(value = "") {
  const el = document.createElement("div");
  el.textContent = String(value);
  return el.innerHTML;
}

function poster(movie) {
  return movie.poster_url || `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><rect width="600" height="900" fill="#171717"/><circle cx="300" cy="390" r="95" fill="none" stroke="#d4af37" stroke-width="8"/><path d="M260 330L390 390L260 450Z" fill="#d4af37"/><text x="300" y="650" fill="#aaa" text-anchor="middle" font-family="Arial" font-size="32">${escapeHtml(movie.title)}</text></svg>`)}`;
}

async function api(path, options = {}) {
  const headers = options.headers || {};
  const token = localStorage.getItem(tokenKey);
  if (token) headers.Authorization = `Bearer ${token}`;
  options.headers = headers;
  const response = await fetch(path, options);
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.detail || `Request failed (${response.status})`);
  }
  return response.json();
}

function toast(message) {
  const el = document.querySelector("#toast");
  el.textContent = message;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3000);
}

function card(movie) {
  return `<article class="movie-card">
    <a class="poster" href="#/movie/${movie.id}">
      <img loading="lazy" src="${escapeHtml(poster(movie))}" alt="${escapeHtml(movie.title)} poster">
      <div class="poster-actions">
        <button class="play-mini" data-play="${movie.id}" aria-label="Play ${escapeHtml(movie.title)}">&#9654;</button>
        <button class="details-mini" data-details="${movie.id}">Details</button>
      </div>
    </a>
    <h3><a href="#/movie/${movie.id}">${escapeHtml(movie.title)}</a></h3>
    <div class="movie-card-meta"><span>${movie.release_year || "New"}</span><span>${escapeHtml(movie.genre || "Movie")}</span><span class="quality">${escapeHtml(movie.quality)}</span></div>
  </article>`;
}

async function loadMovies(params = "") {
  const data = await api(`/api/movies${params}`);
  allMovies = data.items;
  return data;
}

async function home() {
  const data = await loadMovies("?limit=18");
  const movies = data.items;
  const featured = movies[0];
  let continueHtml = "";
  try {
    const history = await api(`/api/watch/${sessionKey}`);
    if (history.length) continueHtml = `<section class="section"><div class="section-head"><h2>Continue Watching</h2></div><div class="movie-grid">${history.slice(0,6).map(card).join("")}</div></section>`;
  } catch {}
  app.innerHTML = `
    ${featured ? `<section class="hero" style="--hero:url('${escapeHtml(featured.backdrop_url || featured.poster_url || "")}')">
      <div class="hero-content">
        <div class="eyebrow">Featured Premiere</div>
        <h1>${escapeHtml(featured.title)}</h1>
        <div class="hero-meta"><span>${featured.quality}</span><span>${featured.release_year || "New"}</span><span>${escapeHtml(featured.language)}</span></div>
        <p>${escapeHtml(featured.description || "Discover a cinematic experience from the MovieHub collection.")}</p>
        <div class="hero-actions"><button class="btn btn-primary" data-play="${featured.id}">&#9654; Watch Now</button><button class="btn btn-secondary" data-details="${featured.id}">More Details</button></div>
      </div>
    </section>` : `<section class="hero" style="--hero:linear-gradient(135deg,#22070c,#080808)"><div class="hero-content"><div class="eyebrow">MovieHub Collection</div><h1>Welcome to<br>the Movies</h1><p>No movies have been uploaded yet. Sign in as admin to add the first title.</p></div></section>`}
    ${continueHtml}
    <section class="section"><div class="section-head"><h2>Recently Added</h2><a href="#/movies">View all &rsaquo;</a></div><div class="movie-grid">${movies.map(card).join("") || `<div class="empty">Your movie library is ready for its first premiere.</div>`}</div></section>
  `;
}

async function moviesRoute() {
  const hash = location.hash;
  const queryIndex = hash.indexOf("?");
  const params = queryIndex >= 0 ? hash.slice(queryIndex) : "";
  const urlParams = new URLSearchParams(params);
  app.innerHTML = `<section class="section" style="padding-top:110px"><div class="section-head"><h2>Explore Movies</h2></div>
    <div class="filters">
      <input id="movieSearch" type="search" value="${escapeHtml(urlParams.get("q") || "")}" placeholder="Search movies">
      <select id="genreFilter"><option value="">All genres</option>${["Action","Adventure","Comedy","Drama","Horror","Romance","Sci-Fi","Thriller","Animation","Documentary"].map(x=>`<option ${urlParams.get("genre")===x?"selected":""}>${x}</option>`).join("")}</select>
      <select id="languageFilter"><option value="">All languages</option>${["Tamil","Telugu","Malayalam","Hindi","English","Other"].map(x=>`<option ${urlParams.get("language")===x?"selected":""}>${x}</option>`).join("")}</select>
      <select id="sortFilter"><option value="newest" ${urlParams.get("sort")!=="title"?"selected":""}>Recently added</option><option value="title" ${urlParams.get("sort")==="title"?"selected":""}>Alphabetical</option><option value="popular">Popular</option></select>
    </div><div id="movieResults" class="movie-grid"></div></section>`;
  async function refresh() {
    const q = document.querySelector("#movieSearch").value;
    const genre = document.querySelector("#genreFilter").value;
    const language = document.querySelector("#languageFilter").value;
    const sort = document.querySelector("#sortFilter").value;
    const search = new URLSearchParams({q, genre, language, sort, limit:"100"});
    try {
      const data = await api(`/api/movies?${search}`);
      document.querySelector("#movieResults").innerHTML = data.items.map(card).join("") || `<div class="empty">No movies match these filters.</div>`;
    } catch (error) { toast(error.message); }
  }
  ["movieSearch","genreFilter","languageFilter","sortFilter"].forEach(id=>{
    document.querySelector("#"+id).addEventListener(id==="movieSearch"?"input":"change", refresh);
  });
  refresh();
}

async function detailsRoute(id) {
  try {
    const movie = await api(`/api/movies/${id}`);
    app.innerHTML = `<section class="details">
      <div class="details-hero" style="--backdrop:url('${escapeHtml(movie.backdrop_url || movie.poster_url || "")}')">
        <img class="details-poster" src="${escapeHtml(poster(movie))}" alt="${escapeHtml(movie.title)} poster">
        <div class="details-info"><div class="eyebrow">${escapeHtml(movie.genre || "Movie")}</div><h1>${escapeHtml(movie.title)}</h1>
          <div class="hero-meta"><span>${escapeHtml(movie.quality)}</span><span>${movie.release_year || "New"}</span><span>${escapeHtml(movie.duration || "")}</span></div>
          <p>${escapeHtml(movie.description || "No description available.")}</p>
          <dl><div><dt>Language</dt><dd>${escapeHtml(movie.language)}</dd></div><div><dt>Director</dt><dd>${escapeHtml(movie.director || "Not listed")}</dd></div><div><dt>Cast</dt><dd>${escapeHtml(movie.cast || "Not listed")}</dd></div></dl>
          <div class="hero-actions"><button class="btn btn-primary" data-play="${movie.id}">&#9654; Watch Now</button>${movie.download_enabled ? `<a class="btn btn-secondary" href="/api/movies/${movie.id}/download">Download Original</a>` : ""}</div>
        </div>
      </div>
      <section class="section"><div class="section-head"><h2>More to Explore</h2></div><div class="movie-grid" id="similarMovies"></div></section>
    </section>`;
    const data = await api("/api/movies?limit=6");
    document.querySelector("#similarMovies").innerHTML = data.items.filter(x=>x.id!==movie.id).slice(0,5).map(card).join("");
  } catch (error) { app.innerHTML = `<section class="section" style="padding-top:120px"><div class="empty">${escapeHtml(error.message)}</div></section>`; }
}

async function playerRoute(id) {
  try {
    const movie = await api(`/api/movies/${id}`);
    let url;
    if (movie.conversion_status === "ready") {
      const playback = await api(`/api/movies/${id}/playback`);
      url = playback.url;
    } else if (movie.conversion_status === "needs_conversion") {
      app.innerHTML = `<section class="section" style="padding-top:120px"><div class="empty"><h2>Preparing this movie</h2><p>This original format needs browser-compatible conversion. An administrator can start conversion from the dashboard.</p><a class="btn btn-primary" href="#/movie/${id}">Back to details</a></div></section>`;
      return;
    } else {
      const playback = await api(`/api/movies/${id}/playback`);
      url = playback.url;
    }
    app.innerHTML = `<section class="player-shell" style="padding-top:110px"><div class="section-head"><h2>${escapeHtml(movie.title)}</h2><a href="#/movie/${id}">Movie details</a></div><div class="video-wrap"><video id="video" controls controlsList="nodownload" playsinline preload="metadata" poster="${escapeHtml(poster(movie))}" src="${escapeHtml(url)}"></video></div></section>`;
    const video = document.querySelector("#video");
    let resume = 0;
    try {
      const history = await api(`/api/watch/${sessionKey}`);
      const row = history.find(x=>x.id===Number(id));
      if (row) resume = row.position;
    } catch {}
    video.addEventListener("loadedmetadata",()=>{ if(resume>0 && resume<video.duration-10) video.currentTime=resume; });
    let lastSave=0;
    video.addEventListener("timeupdate",()=>{
      if(Date.now()-lastSave>5000){lastSave=Date.now();api(`/api/watch?movie_id=${id}&position=${video.currentTime}&duration=${video.duration||0}&session_key=${encodeURIComponent(sessionKey)}`,{method:"POST"}).catch(()=>{});}
    });
  } catch (error) { app.innerHTML = `<section class="section" style="padding-top:120px"><div class="empty">${escapeHtml(error.message)}</div></section>`; }
}

async function loginRoute() {
  app.innerHTML = `<section class="login-wrap"><form class="login-box" id="loginForm"><div class="eyebrow">Secure Access</div><h1>Administrator Login</h1><label>Email<input id="email" type="email" required autocomplete="username"></label><label>Password<input id="password" type="password" required autocomplete="current-password"></label><button class="btn btn-primary">Sign In</button></form></section>`;
  document.querySelector("#loginForm").addEventListener("submit", async event=>{
    event.preventDefault();
    try {
      const data = await api("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:document.querySelector("#email").value,password:document.querySelector("#password").value})});
      localStorage.setItem(tokenKey,data.access_token);
      location.hash="#/admin";
    } catch(error){toast(error.message);}
  });
}

async function adminRoute() {
  if (!localStorage.getItem(tokenKey)) { location.hash="#/login"; return; }
  app.innerHTML = `<section class="admin"><div class="section-head"><h2>Administrator Dashboard</h2><button class="btn btn-secondary" id="logout">Log out</button></div><div class="admin-grid"><aside class="admin-side"><button class="active" data-admin-tab="overview">Overview</button><button data-admin-tab="upload">Upload Movie</button><button data-admin-tab="library">Library</button></aside><div class="admin-panel" id="adminPanel"></div></div></section>`;
  document.querySelector("#logout").onclick=()=>{localStorage.removeItem(tokenKey);location.hash="#/login";}
  document.querySelectorAll("[data-admin-tab]").forEach(button=>button.onclick=()=>showAdminTab(button.dataset.adminTab));
  showAdminTab("overview");
}

async function showAdminTab(tab) {
  document.querySelectorAll("[data-admin-tab]").forEach(b=>b.classList.toggle("active",b.dataset.adminTab===tab));
  const panel=document.querySelector("#adminPanel");
  if(tab==="overview"){
    try{
      const data=await api("/api/admin/stats");
      panel.innerHTML=`<div class="stats"><div class="stat">Total Movies<strong>${data.total_movies}</strong></div><div class="stat">Storage Used<strong>${formatBytes(data.storage_bytes)}</strong></div><div class="stat">Collection<strong>Live</strong></div></div><h3>Recent uploads</h3><div class="movie-grid">${data.recent.map(card).join("")||'<div class="empty">No uploads yet.</div>'}</div>`;
    }catch(error){panel.innerHTML=`<div class="empty">${escapeHtml(error.message)}</div>`;}
  } else if(tab==="library"){
    try{
      const data=await api("/api/movies?limit=100");
      panel.innerHTML=`<h3>Movie Library</h3><div style="overflow-x:auto"><table class="table"><thead><tr><th>Title</th><th>Format</th><th>Size</th><th>Playback</th><th>Actions</th></tr></thead><tbody>${data.items.map(m=>`<tr><td>${escapeHtml(m.title)}</td><td>${escapeHtml(m.original_extension||"")}</td><td>${formatBytes(m.file_size)}</td><td class="${m.conversion_status==="ready"?"convert":"danger"}">${escapeHtml(m.conversion_status)}</td><td><button class="btn btn-secondary" data-convert="${m.id}">Convert</button> <button class="btn btn-secondary danger" data-delete="${m.id}">Delete</button></td></tr>`).join("")}</tbody></table></div>`;
      panel.querySelectorAll("[data-delete]").forEach(button=>button.onclick=async()=>{
        if(!confirm("Delete this movie and its cloud files?"))return;
        try{await api(`/api/admin/movies/${button.dataset.delete}`,{method:"DELETE"});toast("Movie deleted");showAdminTab("library");}catch(error){toast(error.message);}
      });
      panel.querySelectorAll("[data-convert]").forEach(button=>button.onclick=async()=>{
        try{await api(`/api/admin/movies/${button.dataset.convert}/convert`,{method:"POST"});toast("Conversion queued");showAdminTab("library");}catch(error){toast(error.message);}
      });
    }catch(error){panel.innerHTML=`<div class="empty">${escapeHtml(error.message)}</div>`;}
  } else {
    panel.innerHTML=`<h3>Upload a new movie</h3><form id="uploadForm">
      <div class="form-grid">
        <label>Movie title *<input name="title" required></label><label>Release year<input name="release_year" type="number" min="1888" max="2100"></label>
        <label>Genre<input name="genre" placeholder="Drama, Action"></label><label>Language<select name="language"><option>Tamil</option><option>Telugu</option><option>Malayalam</option><option>Hindi</option><option>English</option><option>Other</option></select></label>
        <label>Duration<input name="duration" placeholder="2h 15m"></label><label>Quality<select name="quality"><option>HD</option><option>Full HD</option><option>4K</option><option>SD</option></select></label>
        <label>Director<input name="director"></label><label>Cast<input name="cast" placeholder="Actor names"></label>
        <label class="full">Tags<input name="tags" placeholder="award-winning, thriller"></label>
        <label class="full">Description<textarea name="description"></textarea></label>
        <label class="full">Movie file *<div class="upload-zone" id="videoZone">Drop a video here or click to select<input id="videoFile" name="movie_file" type="file" accept=".mp4,.mkv,.avi,.mov,.wmv,.flv,.webm,.mpeg,.mpg,.m4v,.3gp,.ts,.vob,.ogv,.asf,.mxf,video/*" required hidden></div></label>
        <label class="full">Poster image<div class="upload-zone" id="posterZone">Drop a poster here or click to select<input id="posterFile" name="poster_file" type="file" accept=".jpg,.jpeg,.png,.webp,.avif,image/*" hidden></div></label>
        <label class="full"><input name="download_enabled" type="checkbox" checked style="width:auto"> Allow original file downloads</label>
      </div><progress id="uploadProgress" value="0" max="100" hidden></progress><button class="btn btn-primary" id="uploadButton" style="margin-top:18px">Upload Movie</button>
    </form>`;
    setupUploadZone("videoZone","videoFile");
    setupUploadZone("posterZone","posterFile");
    document.querySelector("#uploadForm").addEventListener("submit",uploadMovie);
  }
}

function setupUploadZone(zoneId,fileId){
  const zone=document.querySelector("#"+zoneId),input=document.querySelector("#"+fileId);
  zone.onclick=()=>input.click();
  ["dragenter","dragover"].forEach(type=>zone.ondragover=e=>{e.preventDefault();zone.classList.add("drag")});
  ["dragleave","drop"].forEach(type=>zone.ondragleave=()=>zone.classList.remove("drag"));
  zone.ondrop=e=>{e.preventDefault();zone.classList.remove("drag");if(e.dataTransfer.files.length){input.files=e.dataTransfer.files;zone.firstChild.textContent=e.dataTransfer.files[0].name+" "}};
  input.onchange=()=>zone.firstChild.textContent=(input.files[0]?.name||"File selected")+" ";
}

async function uploadMovie(event){
  event.preventDefault();
  const form=event.target;
  const video=form.querySelector("#videoFile");
  if(!video.files.length){toast("Select a movie file");return;}
  const progress=form.querySelector("#uploadProgress"),button=form.querySelector("#uploadButton");
  progress.hidden=false;button.disabled=true;
  try {
    const videoSignature=await api("/api/admin/upload-signature",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({filename:video.files[0].name,content_type:video.files[0].type||"video/octet-stream",folder:"original"})});
    await putToSignedUrl(videoSignature.upload_url,video.files[0],video.files[0].type||"video/octet-stream",progress);
    let posterUrl="";
    const posterInput=form.querySelector("#posterFile");
    if(posterInput.files.length){
      const posterSignature=await api("/api/admin/upload-signature",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({filename:posterInput.files[0].name,content_type:posterInput.files[0].type||"image/jpeg",folder:"posters"})});
      await putToSignedUrl(posterSignature.upload_url,posterInput.files[0],posterInput.files[0].type||"image/jpeg",null);
      posterUrl=posterSignature.public_url;
    }
    const formData=new FormData(form);
    const payload={
      title:formData.get("title"),
      description:formData.get("description")||"",
      release_year:Number(formData.get("release_year"))||0,
      duration:formData.get("duration")||"",
      genre:formData.get("genre")||"",
      language:formData.get("language")||"English",
      quality:formData.get("quality")||"HD",
      cast:formData.get("cast")||"",
      director:formData.get("director")||"",
      tags:formData.get("tags")||"",
      poster_url:posterUrl,
      download_enabled:formData.has("download_enabled"),
      original_object:videoSignature.object,
      original_filename:video.files[0].name,
      original_extension:videoSignature.extension,
      file_size:video.files[0].size
    };
    await api("/api/admin/movies/from-storage",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
    progress.value=100;toast("Movie uploaded successfully");showAdminTab("library");
  } catch(error){toast(error.message);} finally {button.disabled=false;}
}

function putToSignedUrl(url,file,type,progress){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();
    xhr.open("PUT",url);
    xhr.setRequestHeader("Content-Type",type);
    xhr.upload.onprogress=e=>{if(progress&&e.lengthComputable)progress.value=e.loaded/e.total*100};
    xhr.onload=()=>xhr.status>=200&&xhr.status<300?resolve():reject(new Error(`Cloud upload failed (${xhr.status})`));
    xhr.onerror=()=>reject(new Error("Network upload failed"));
    xhr.send(file);
  });
}

function formatBytes(bytes=0){
  if(!bytes)return "0 B";
  const units=["B","KB","MB","GB","TB"];
  const i=Math.min(units.length-1,Math.floor(Math.log(bytes)/Math.log(1024)));
  return `${(bytes/Math.pow(1024,i)).toFixed(i?1:0)} ${units[i]}`;
}

function staticPage(name){
  const pages={
    about:["About MovieHub","MovieHub is a private cinematic library and public streaming platform built for fast, reliable cloud video delivery."],
    contact:["Contact","For account or library support, contact the website administrator."],
    privacy:["Privacy Policy","MovieHub stores administrator account data and anonymous watch progress used to resume playback."],
    terms:["Terms of Use","Only upload or stream media that you own or have permission to distribute."]
  };
  const [title,body]=pages[name]||["Page","Content unavailable"];
  app.innerHTML=`<section class="section" style="padding-top:130px;max-width:850px;margin:auto"><h1 style="font-family:'Bebas Neue';font-size:52px">${title}</h1><p style="line-height:1.8;color:#bbb">${body}</p></section>`;
}

async function route(){
  const hash=location.hash||"#/";
  const path=hash.slice(1).split("?")[0];
  if(path==="/"||path==="")await home();
  else if(path.startsWith("/movies"))await moviesRoute();
  else if(path.startsWith("/movie/"))await detailsRoute(path.split("/")[2]);
  else if(path.startsWith("/watch/"))await playerRoute(path.split("/")[2]);
  else if(path==="/login")await loginRoute();
  else if(path==="/admin")await adminRoute();
  else if(["/about","/contact","/privacy","/terms"].includes(path))staticPage(path.slice(1));
  else app.innerHTML=`<section class="section" style="padding-top:120px"><div class="empty">Page not found</div></section>`;
  window.scrollTo({top:0,behavior:"instant"});
}

document.addEventListener("click",event=>{
  const play=event.target.closest("[data-play]");
  const details=event.target.closest("[data-details]");
  if(play){location.hash=`#/watch/${play.dataset.play}`;}
  if(details){location.hash=`#/movie/${details.dataset.details}`;}
});

document.querySelector("#profileBtn").onclick=()=>location.hash=localStorage.getItem(tokenKey)?"#/admin":"#/login";
document.querySelector("#searchToggle").onclick=()=>document.querySelector("#searchPanel").classList.add("open");
document.querySelector("#closeSearch").onclick=()=>document.querySelector("#searchPanel").classList.remove("open");
document.querySelector("#globalSearch").addEventListener("keydown",event=>{
  if(event.key==="Enter"){
    location.hash=`#/movies?q=${encodeURIComponent(event.target.value)}`;
    document.querySelector("#searchPanel").classList.remove("open");
  }
});
window.addEventListener("hashchange",route);
route().finally(()=>{loading.style.opacity="0";setTimeout(()=>loading.remove(),500)});
if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));
