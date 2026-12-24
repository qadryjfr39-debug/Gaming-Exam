(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const fa = new Intl.NumberFormat('fa-IR');
  const categories = [
    ['نقش‌های دستوری','⌘','نقش واژه‌ها در جمله و گروه‌های اسمی'],
    ['واژگان و معنی واژه','✎','مترادف، متضاد و معنی واژه‌ها'],
    ['املا و درست‌نویسی','✓','املای معیار و انتخاب شکل درست'],
    ['آرایه‌های ادبی','✧','تشبیه، استعاره، کنایه و دیگر آرایه‌ها'],
    ['معنی و مفهوم شعر','❝','درک پیام و مفهوم بیت‌ها'],
    ['دستور زبان و ساخت جمله','≋','ساخت واژه و جمله و روابط دستوری'],
    ['قافیه، وزن و قالب شعر','♫','قافیه، ردیف، وزن و قالب‌های شعری'],
    ['تاریخ ادبیات و آثار','▧','شاعران، نویسندگان و آثار شناخته‌شده'],
    ['درک مطلب نثر','¶','برداشت و استنباط از متن‌های کوتاه'],
    ['نگارش و نشانه‌گذاری','؛','نشانه‌ها و اصول نگارش فارسی']
  ];
  const STORAGE = { history:'farsisanj_history_v1', bookmarks:'farsisanj_bookmarks_v1', theme:'farsisanj_theme_v1' };
  let questions = [];
  let quiz = null;
  let timerInterval = null;
  let bankPage = 0;
  let bankFiltered = [];
  let toastTimer = null;
  let lastResult = null;

  const readStore = (key, fallback) => {
    try { const value = JSON.parse(localStorage.getItem(key)); return value ?? fallback; }
    catch { return fallback; }
  };
  const writeStore = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { notify('ذخیره‌سازی در این مرورگر در دسترس نیست.'); } };
  const history = () => readStore(STORAGE.history, []);
  const bookmarks = () => readStore(STORAGE.bookmarks, []);
  const isBookmarked = id => bookmarks().includes(id);
  const notify = message => {
    const el = $('#toast'); if (!el) return;
    el.textContent = message; el.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  };
  const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const shuffle = array => {
    const copy = [...array];
    for (let i=copy.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [copy[i],copy[j]]=[copy[j],copy[i]]; }
    return copy;
  };
  const getQuestion = id => questions.find(q => q.id === id);
  const renderCategories = () => {
    const options = categories.map(([name]) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
    $('#homeCategory').insertAdjacentHTML('beforeend', options);
    $('#bankCategory').insertAdjacentHTML('beforeend', options);
    $('#categoryCards').innerHTML = categories.map(([name,icon,desc]) => {
      const count = questions.filter(q=>q.category===name).length;
      return `<button class="category-card" data-category="${escapeHtml(name)}"><span class="cat-icon">${icon}</span><b>${escapeHtml(name)}</b><small>${fa.format(count)} پرسش · ${escapeHtml(desc)}</small></button>`;
    }).join('');
    $('#totalStat').textContent=fa.format(questions.length);
    $('#categoryStat').textContent=fa.format(new Set(questions.map(q=>q.category)).size);
    $('#bankTotal').textContent=fa.format(questions.length);
    const topics = [...new Set(questions.map(q=>q.topic))].sort((a,b)=>a.localeCompare(b,'fa'));
    $('#bankTopic').insertAdjacentHTML('beforeend', topics.map(t=>`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join(''));
    updateAttemptStat();
  };
  const showView = name => {
    $$('.view').forEach(el=>el.classList.toggle('active',el.id===`${name}View`));
    $$('.nav-link').forEach(el=>el.classList.toggle('active',el.dataset.view===name));
    if(name==='progress') renderProgress();
    if(name==='bank') renderBank();
    window.scrollTo({top:0,behavior:'smooth'});
  };
  const updateAttemptStat = () => $('#attemptStat').textContent=fa.format(history().length);
  const filteredQuestions = (category,difficulty) => questions.filter(q=>(category==='all'||q.category===category)&&(difficulty==='all'||q.difficulty===difficulty));
  const beginQuiz = ({category='all',difficulty='all',mode='practice',count=10,ids=null}={}) => {
    let pool = ids ? questions.filter(q=>ids.includes(q.id)) : filteredQuestions(category,difficulty);
    if (!pool.length) { notify('برای این فیلتر پرسشی پیدا نشد.'); return; }
    const size = Math.min(Number(count)||10,pool.length);
    const selected = shuffle(pool).slice(0,size);
    quiz = { items:selected, mode, answers:Array(size).fill(null), index:0, startedAt:Date.now(), secondsLeft:mode==='timed'?size*35:0, category, difficulty };
    clearInterval(timerInterval);
    showView('quiz');
    $('#quizModeLabel').textContent = mode==='practice'?'تمرینی':mode==='timed'?'زمان‌دار':'آزمون استاندارد';
    $('#timerWrap').hidden = mode!=='timed';
    if(mode==='timed') startTimer();
    renderQuestion();
  };
  const startTimer = () => {
    const tick=()=>{
      if(!quiz) return;
      const sec=Math.max(0,quiz.secondsLeft);
      $('#timer').textContent=`${fa.format(Math.floor(sec/60)).padStart(2,'۰')}:${fa.format(sec%60).padStart(2,'۰')}`;
      if(sec<=0){clearInterval(timerInterval); finishQuiz(true);}
      else quiz.secondsLeft--;
    };
    tick(); timerInterval=setInterval(tick,1000);
  };
  const renderQuestion = () => {
    if(!quiz) return;
    const q=quiz.items[quiz.index], selected=quiz.answers[quiz.index];
    const total=quiz.items.length, progress=(quiz.index+1)/total*100;
    $('#progressText').textContent=`پرسش ${fa.format(quiz.index+1)} از ${fa.format(total)}`;
    $('#progressPercent').textContent=`${fa.format(Math.round(progress))}٪`;
    $('#progressBar').style.width=`${progress}%`;
    $('#questionCategory').textContent=q.category;
    $('#questionLevel').textContent=q.difficulty;
    $('#questionLevel').dataset.level=q.difficulty;
    $('#questionNumber').textContent=`پرسش ${fa.format(quiz.index+1).padStart(2,'۰')}`;
    $('#questionText').textContent=q.question;
    $('#hintBox').hidden=true; $('#hintBox').textContent=`راهنما: ${q.hint}`;
    $('#hintButton').textContent='؟ راهنمایی';
    $('#bookmarkButton').textContent=isBookmarked(q.id)?'★ نشان‌شده':'☆ نشان‌کردن';
    $('#optionsList').innerHTML=q.options.map((option,i)=>{
      let cls='';
      if(quiz.mode==='practice'&&selected!==null){ if(i===q.answer) cls='correct'; else if(i===selected) cls='wrong'; }
      else if(selected===i) cls='selected';
      const locked=quiz.mode==='practice'&&selected!==null;
      return `<button class="option ${cls}" data-option="${i}" ${locked?'disabled':''}><span class="option-letter">${'ABCD'[i]}</span><span>${escapeHtml(option)}</span></button>`;
    }).join('');
    const feedback=$('#feedbackBox');
    if(quiz.mode==='practice'&&selected!==null){
      const good=selected===q.answer;
      feedback.hidden=false; feedback.className=`feedback-box ${good?'good':'bad'}`;
      feedback.innerHTML=`<b>${good?'✓ پاسخ درست است':'✕ این پاسخ درست نیست'}</b>${escapeHtml(q.explanation)}`;
    }else{feedback.hidden=true;feedback.innerHTML='';}
    $('#nextQuestion').disabled=selected===null;
    $('#nextQuestion').innerHTML=quiz.index===total-1?'پایان و مشاهدهٔ نتیجه <span>←</span>':'پرسش بعدی <span>←</span>';
  };
  const chooseOption = index => {
    if(!quiz || quiz.answers[quiz.index]!==null) return;
    quiz.answers[quiz.index]=index;
    renderQuestion();
  };
  const nextQuestion = () => {
    if(!quiz || quiz.answers[quiz.index]===null) return;
    if(quiz.index===quiz.items.length-1){finishQuiz(false);return;}
    quiz.index++; renderQuestion();
  };
  const finishQuiz = timedOut => {
    if(!quiz) return;
    clearInterval(timerInterval); timerInterval=null;
    const correct=quiz.items.reduce((n,q,i)=>n+(quiz.answers[i]===q.answer?1:0),0);
    const answered=quiz.answers.filter(x=>x!==null).length;
    const wrong=answered-correct, skipped=quiz.items.length-answered;
    const percent=Math.round(correct/quiz.items.length*100);
    const duration=Math.round((Date.now()-quiz.startedAt)/1000);
    const record={id:`${Date.now()}`,date:new Date().toISOString(),mode:quiz.mode,total:quiz.items.length,correct,wrong,skipped,percent,duration,category:quiz.category,difficulty:quiz.difficulty,items:quiz.items.map((q,i)=>({id:q.id,selected:quiz.answers[i]}))};
    const list=history(); list.unshift(record); writeStore(STORAGE.history,list.slice(0,50));
    lastResult={...record,questions:quiz.items}; updateAttemptStat(); quiz=null; renderResults(lastResult,timedOut); showView('results');
  };
  const renderResults = (result,timedOut=false) => {
    const {correct,wrong,skipped,total,percent,items}=result;
    $('#resultTitle').textContent=timedOut?'زمان آزمون به پایان رسید':'آزمون به پایان رسید';
    $('#resultSubtitle').textContent=`${fa.format(total)} پرسش · ${fa.format(Math.floor(result.duration/60))} دقیقه و ${fa.format(result.duration%60)} ثانیه`;
    $('#scoreValue').textContent=fa.format(percent);
    $('#scoreRing').style.setProperty('--score',`${percent}%`);
    $('#scoreHeading').textContent=percent>=90?'درخشان!':percent>=70?'آفرین، مسیرت خوب است':percent>=50?'پایه‌ات در حال شکل‌گیری است':'وقت یک مرور هوشمندانه است';
    $('#scoreMessage').textContent=percent>=90?'تسلط خوبی نشان دادی؛ حالا سطح دشواری را بالاتر ببر.':percent>=70?'با مرور چند نکته می‌توانی به تسلط بیشتری برسی.':'پاسخ‌های تشریحی را بخوان و پرسش‌های اشتباه را دوباره تمرین کن.';
    $('#correctCount').textContent=fa.format(correct); $('#wrongCount').textContent=fa.format(wrong); $('#skipCount').textContent=fa.format(skipped);
    $('#reviewList').innerHTML=result.questions.map((q,i)=>{
      const picked=result.items[i]?.selected??null, good=picked===q.answer;
      return `<article class="review-item"><div class="review-title"><span class="review-status ${good?'good':'bad'}">${good?'✓':'!'}</span><h3>${fa.format(i+1)}. ${escapeHtml(q.question)}</h3></div><p>پاسخ تو: <b>${picked===null?'بدون پاسخ':escapeHtml(q.options[picked])}</b> · پاسخ درست: <b>${escapeHtml(q.options[q.answer])}</b></p><details><summary>دیدن توضیح پاسخ</summary><p>${escapeHtml(q.explanation)}</p></details></article>`;
    }).join('');
    $('#retryWrong').disabled=wrong+skipped===0;
  };
  const toggleBookmark = id => {
    const list=bookmarks(); const at=list.indexOf(id);
    if(at>=0) list.splice(at,1); else list.unshift(id);
    writeStore(STORAGE.bookmarks,list); updateBookmarkStat();
  };
  const updateBookmarkStat = () => $('#bookmarkCount').textContent=fa.format(bookmarks().length);
  const bankItemHtml = q => `<article class="bank-item"><div><div class="meta"><b>${escapeHtml(q.category)}</b><span>•</span><span>${escapeHtml(q.topic)}</span><span class="level-pill" data-level="${escapeHtml(q.difficulty)}">${escapeHtml(q.difficulty)}</span></div><h3>${escapeHtml(q.question)}</h3></div><div class="actions"><button class="mini-action" data-practice="${q.id}">تمرین این پرسش</button><button class="mini-action" data-bookmark="${q.id}">${isBookmarked(q.id)?'★':'☆'}</button></div></article>`;
  const renderBank = () => {
    const term=$('#bankSearch').value.trim().toLocaleLowerCase('fa');
    const category=$('#bankCategory').value, difficulty=$('#bankDifficulty').value, topic=$('#bankTopic').value;
    bankFiltered=questions.filter(q=>(category==='all'||q.category===category)&&(difficulty==='all'||q.difficulty===difficulty)&&(topic==='all'||q.topic===topic)&&(!term||`${q.question} ${q.topic} ${q.category}`.toLocaleLowerCase('fa').includes(term)));
    const pages=Math.max(1,Math.ceil(bankFiltered.length/20)); bankPage=Math.min(bankPage,pages-1);
    const chunk=bankFiltered.slice(bankPage*20,(bankPage+1)*20);
    $('#bankSummary').textContent=`${fa.format(bankFiltered.length)} پرسش پیدا شد`;
    $('#bankList').innerHTML=chunk.length?chunk.map(bankItemHtml).join(''):'<div class="empty-state">پرسشی با این مشخصات پیدا نشد. فیلترها را کمی تغییر بده.</div>';
    $('#pageLabel').textContent=`صفحه ${fa.format(bankPage+1)} از ${fa.format(pages)}`;
    $('#prevPage').disabled=bankPage===0; $('#nextPage').disabled=bankPage>=pages-1;
  };
  const renderProgress = () => {
    const list=history(), total=list.reduce((n,x)=>n+x.total,0), correct=list.reduce((n,x)=>n+x.correct,0);
    $('#historyAttempts').textContent=fa.format(list.length); $('#historyAnswered').textContent=fa.format(total);
    $('#historyAccuracy').textContent=`${fa.format(total?Math.round(correct/total*100):0)}٪`;
    updateBookmarkStat();
    $('#historyList').innerHTML=list.length?list.slice(0,12).map(x=>{
      const date=new Date(x.date); const dateText=date.toLocaleDateString('fa-IR',{year:'numeric',month:'short',day:'numeric'});
      return `<article class="history-item"><span class="history-icon">▤</span><div><b>${x.category==='all'?'آزمون ترکیبی':escapeHtml(x.category||'آزمون فارسی')}</b><small>${dateText} · ${fa.format(x.total)} پرسش · ${x.mode==='timed'?'زمان‌دار':x.mode==='exam'?'استاندارد':'تمرینی'}</small></div><span class="history-score">${fa.format(x.percent)}٪</span></article>`;
    }).join(''):'<div class="empty-state">هنوز آزمونی انجام نداده‌ای. اولین تلاش را از صفحهٔ خانه شروع کن.</div>';
    const saved=bookmarks().map(getQuestion).filter(Boolean);
    $('#savedList').innerHTML=saved.length?saved.map(bankItemHtml).join(''):'<div class="empty-state">هنوز پرسشی نشان نکرده‌ای. در بانک سؤال کنار هر پرسش ستاره را بزن.</div>';
  };
  const events = () => {
    $$('.nav-link').forEach(btn=>btn.addEventListener('click',()=>showView(btn.dataset.view)));
    $$('[data-go]').forEach(btn=>btn.addEventListener('click',()=>showView(btn.dataset.go)));
    $('#categoryCards').addEventListener('click',e=>{const btn=e.target.closest('[data-category]');if(!btn)return;$('#homeCategory').value=btn.dataset.category;$('#homeDifficulty').value='all';$('#homeMode').value='practice';$('#homeCount').value='۱۰';beginQuiz({category:btn.dataset.category,mode:'practice',count:10});});
    $('#startQuick').addEventListener('click',()=>beginQuiz({mode:'practice',count:10}));
    $('#startConfigured').addEventListener('click',()=>beginQuiz({category:$('#homeCategory').value,difficulty:$('#homeDifficulty').value,mode:$('#homeMode').value,count:$('#homeCount').value.replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))}));
    $('#optionsList').addEventListener('click',e=>{const btn=e.target.closest('[data-option]');if(btn)chooseOption(Number(btn.dataset.option));});
    $('#nextQuestion').addEventListener('click',nextQuestion);
    $('#hintButton').addEventListener('click',()=>{$('#hintBox').hidden=!$('#hintBox').hidden;$('#hintButton').textContent=$('#hintBox').hidden?'؟ راهنمایی':'بستن راهنما';});
    $('#bookmarkButton').addEventListener('click',()=>{if(!quiz)return;toggleBookmark(quiz.items[quiz.index].id);$('#bookmarkButton').textContent=isBookmarked(quiz.items[quiz.index].id)?'★ نشان‌شده':'☆ نشان‌کردن';});
    $('#quitQuiz').addEventListener('click',()=>{if(confirm('از آزمون خارج می‌شوی و نتیجهٔ این نوبت ثبت نمی‌شود. ادامه می‌دهی؟')){clearInterval(timerInterval);quiz=null;showView('home');}});
    ['bankSearch','bankCategory','bankDifficulty','bankTopic'].forEach(id=>$('#'+id).addEventListener(id==='bankSearch'?'input':'change',()=>{bankPage=0;renderBank();}));
    $('#prevPage').addEventListener('click',()=>{bankPage=Math.max(0,bankPage-1);renderBank();});
    $('#nextPage').addEventListener('click',()=>{bankPage++;renderBank();});
    document.body.addEventListener('click',e=>{
      const practice=e.target.closest('[data-practice]'); if(practice){const id=practice.dataset.practice;beginQuiz({mode:'practice',count:1,ids:[id]});return;}
      const mark=e.target.closest('[data-bookmark]');if(mark){toggleBookmark(mark.dataset.bookmark);mark.textContent=isBookmarked(mark.dataset.bookmark)?'★':'☆';if($('#progressView').classList.contains('active'))renderProgress();}
    });
    $('#retryWrong').addEventListener('click',()=>{if(!lastResult)return;const ids=lastResult.items.filter(x=>{const q=getQuestion(x.id);return q&&x.selected!==q.answer;}).map(x=>x.id);if(ids.length)beginQuiz({ids,mode:'practice',count:ids.length});});
    $('#newExam').addEventListener('click',()=>{showView('home');});
    $('#toggleAllReview').addEventListener('click',()=>{const all=$$('#reviewList details');const open=all.some(d=>!d.open);all.forEach(d=>d.open=open);$('#toggleAllReview').textContent=open?'بستن همه':'نمایش همه';});
    $('#clearProgress').addEventListener('click',()=>{if(confirm('تاریخچهٔ آزمون‌ها پاک شود؟ نشان‌کردن پرسش‌ها باقی می‌ماند.')){writeStore(STORAGE.history,[]);renderProgress();updateAttemptStat();notify('تاریخچه پاک شد.');}});
    $('#themeToggle').addEventListener('click',()=>{document.body.classList.toggle('dark');writeStore(STORAGE.theme,document.body.classList.contains('dark')?'dark':'light');});
  };
  const init = async () => {
    const theme=readStore(STORAGE.theme,'light'); if(theme==='dark')document.body.classList.add('dark');
    try {
      const response=await fetch('./questions.json.gz.b64'); if(!response.ok)throw new Error('HTTP '+response.status);
      const encoded=(await response.text()).trim();
      const binary=atob(encoded);
      const bytes=Uint8Array.from(binary, ch=>ch.charCodeAt(0));
      if(!('DecompressionStream' in window))throw new Error('مرورگر از بازکردن بانک فشرده پشتیبانی نمی‌کند.');
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      questions=await new Response(stream).json();
      if(!Array.isArray(questions)||questions.length!==1000)throw new Error('بانک پرسش نامعتبر است.');
      renderCategories(); events();
      if('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./service-worker.js').catch(()=>{});
    } catch(error) {
      console.error(error);
      $('#mainContent').innerHTML='<div class="empty-state" style="margin:60px auto;max-width:620px">بارگذاری بانک سؤال انجام نشد. صفحه را یک بار تازه‌سازی کن و اتصال اینترنت را بررسی کن.</div>';
    }
  };
  init();
})();