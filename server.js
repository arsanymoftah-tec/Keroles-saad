const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(cors());
app.use(express.json());

const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
app.use('/uploads', express.static(uploadDir));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + '-' + Math.round(Math.random() * 1E9) + ext);
  }
});
const upload = multer({ storage, limits: { fileSize: 500 * 1024 * 1024 } });

let users = [
  { _id:'admin1', fullName:'مدير النظام', phone:'01000000000', parentPhone:'01000000001', email:'admin@keroles.com', password:'Admin@123', role:'admin', governorate:'القاهرة', grade:'', isBlocked:false, wallet:9999, enrolledCourses:[], maxDevices:10, avatar:'' }
];
let grades = [], courses = [], units = [], lessons = [], exams = [];
let examAttempts = [], payments = [];
let coupons = [];
let rechargeCodes = [
  { _id:'rc1', code:'TEST100', amount:100, maxUses:100, usedCount:0, isActive:true },
  { _id:'rc2', code:'TEST500', amount:500, maxUses:50, usedCount:0, isActive:true },
  { _id:'rc3', code:'TEST1000', amount:1000, maxUses:10, usedCount:0, isActive:true }
];
let watchedLessons = [], devices = [], notifications = [], messages = [];
let settings = {
  platformName:'أكاديمية كرولس سعد', logo:'', primaryColor:'#D4A574', secondaryColor:'#8B5E3C',
  heroTitle:'تعلم الكيمياء', heroDescription:'أتقن الكيمياء بسهولة',
  teacherName:'كيرلس سعد', teacherImage:'', contactPhone:'01000000000',
  contactEmail:'info@keroles.com', defaultMaxDevices:3
};

function auth(req,res,next){
  const t=(req.headers.authorization||'').replace('Bearer ','');
  const u=users.find(u=>'token_'+u._id===t);
  if(!u) return res.status(401).json({message:'غير مصرح'});
  if(u.isBlocked) return res.status(403).json({message:'الحساب محظور'});
  req.user=u; next();
}
function adminAuth(req,res,next){
  const t=(req.headers.authorization||'').replace('Bearer ','');
  const u=users.find(u=>'token_'+u._id===t);
  if(!u||u.role!=='admin') return res.status(403).json({message:'غير مصرح'});
  req.user=u; next();
}

// Auth
app.post('/api/auth/login', (req,res)=>{
  const {login,password}=req.body;
  const u=users.find(u=>(u.phone===login||u.email===login)&&u.password===password);
  if(!u) return res.status(401).json({message:'بيانات غير صحيحة'});
  if(u.isBlocked) return res.status(403).json({message:'الحساب محظور'});
  const r={...u}; delete r.password; r.accessToken='token_'+u._id;
  res.json(r);
});
app.post('/api/auth/register', (req,res)=>{
  const {fullName,phone,parentPhone,email,password,governorate,grade}=req.body;
  if(!fullName||!phone||!parentPhone||!email||!password||!governorate||!grade) return res.status(400).json({message:'جميع الحقول مطلوبة'});
  if(phone===parentPhone) return res.status(400).json({message:'رقم الهاتف يختلف عن ولي الأمر'});
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({message:'بريد غير صحيح'});
  if(users.find(u=>u.phone===phone||u.email===email)) return res.status(400).json({message:'المستخدم موجود'});
  const u={_id:uuidv4(),fullName,phone,parentPhone,email,password,governorate,grade,role:'student',isBlocked:false,wallet:0,enrolledCourses:[],maxDevices:3,avatar:''};
  users.push(u); const r={...u}; delete r.password; r.accessToken='token_'+u._id;
  res.status(201).json(r);
});
app.get('/api/auth/me', auth, (req,res)=>{ const r={...req.user}; delete r.password; res.json({user:r,wallet:{balance:req.user.wallet||0}}); });
app.get('/api/settings', (req,res)=>res.json(settings));
app.get('/api/grades', (req,res)=>res.json(grades));

// Courses
app.get('/api/courses', (req,res)=>{
  let r=courses.filter(c=>c.isPublished!==false);
  if(req.query.gradeId) r=r.filter(c=>c.gradeId===req.query.gradeId);
  if(req.query.search) r=r.filter(c=>c.title.includes(req.query.search));
  res.json(r);
});
app.post('/api/courses', (req,res)=>{
  const slug=(req.body.title||'course').replace(/\s+/g,'-').toLowerCase()+'-'+Date.now();
  const c={...req.body,_id:uuidv4(),slug,enrolledStudents:0}; courses.push(c); res.status(201).json(c);
});
app.get('/api/courses/featured', (req,res)=>res.json(courses.filter(c=>c.featured)));
app.get('/api/courses/:slug', (req,res)=>{
  const c=courses.find(c=>c.slug===req.params.slug)||courses[0];
  if(!c) return res.status(404).json({message:'غير موجود'});
  const us=units.filter(u=>u.courseId===c._id).sort((a,b)=>a.order-b.order);
  const ls=lessons.filter(l=>l.courseId===c._id).sort((a,b)=>a.order-b.order);
  const es=exams.filter(e=>e.courseId===c._id);
  let enrolled=false;
  if(req.headers.authorization){ const t=(req.headers.authorization||'').replace('Bearer ',''); const u=users.find(u=>'token_'+u._id===t); enrolled=u?.enrolledCourses?.includes(c._id); }
  res.json({course:c,units:us,lessons:ls,exams:es,isEnrolled:enrolled});
});

// Lessons
app.get('/api/lessons/:lessonId', auth, (req,res)=>{
  const l=lessons.find(l=>l._id===req.params.lessonId);
  if(!l) return res.status(404).json({message:'الدرس غير موجود'});
  const course=courses.find(c=>c._id===l.courseId);
  const isEnrolled=(req.user.enrolledCourses||[]).includes(course?._id);
  const isFree=!course?.price||course?.price===0||course?.price==='0';
  if(!isEnrolled&&!isFree&&req.user.role!=='admin') return res.status(403).json({message:'يجب الاشتراك أولاً'});
  res.json({lesson:l,exam:exams.find(e=>e.lessonId===l._id)||null});
});

// Exams
app.get('/api/exams/:examId', auth, (req,res)=>{
  const e=exams.find(e=>e._id===req.params.examId);
  if(!e) return res.status(404).json({message:'غير موجود'});
  const course=courses.find(c=>c._id===e.courseId);
  const isEnrolled=(req.user.enrolledCourses||[]).includes(course?._id);
  const isFree=!course?.price||course?.price===0;
  if(!isEnrolled&&!isFree&&req.user.role!=='admin'){
    const last=examAttempts.filter(a=>a.examId===e._id&&a.userId===req.user._id).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt))[0];
    if(last) return res.json({exam:null,lastResult:last});
    return res.status(403).json({message:'يجب الاشتراك أولاً'});
  }
  const attempts=examAttempts.filter(a=>a.examId===e._id&&a.userId===req.user._id).length;
  if(attempts>=(e.maxAttempts||3)){
    const last=examAttempts.filter(a=>a.examId===e._id&&a.userId===req.user._id).sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt))[0];
    return res.json({exam:null,lastResult:last,noAttemptsLeft:true});
  }
  const shuffled=[...e.questions].sort(()=>Math.random()-0.5);
  res.json({exam:{...e,questions:shuffled.map(q=>({...q,correctAnswer:undefined}))},lastResult:null});
});

app.post('/api/exams/:examId/submit', auth, (req,res)=>{
  const e=exams.find(e=>e._id===req.params.examId);
  if(!e) return res.status(404).json();
  const {answers}=req.body;
  let score=0;
  const graded=e.questions.map((q,i)=>{
    if(q.type==='essay') return {...q,userAnswer:answers[i]||'',isCorrect:null,correctAnswer:null};
    const ua=answers[i]!==undefined?String(answers[i]):null;
    let correct=false;
    if(q.type==='truefalse') correct=ua===String(q.correctAnswer);
    else correct=parseInt(ua)===q.correctAnswer;
    if(correct) score+=(q.points||1);
    return {...q,userAnswer:ua,isCorrect:correct,correctAnswer:q.correctAnswer};
  });
  const tp=e.questions.reduce((s,q)=>s+(q.type==='essay'?0:(q.points||1)),0);
  const pct=tp>0?Math.round((score/tp)*100):100;
  const passed=pct>=(e.passingScore||60);
  examAttempts.push({_id:uuidv4(),examId:e._id,userId:req.user._id,courseId:e.courseId,score,totalPoints:tp,percentage:pct,passed,answers:graded,createdAt:new Date().toISOString()});
  res.json({score,totalPoints:tp,percentage:pct,passed,answers:graded});
});

// Wallet & Payments
app.post('/api/wallet/recharge', auth, (req,res)=>{
  const {code}=req.body; if(!code||!code.trim()) return res.status(400).json({message:'أدخل كود'});
  const rc=rechargeCodes.find(c=>c.code===code.trim().toUpperCase()&&c.isActive&&c.usedCount<c.maxUses);
  if(!rc) return res.status(400).json({message:'كود غير صالح'});
  req.user.wallet=(req.user.wallet||0)+rc.amount; rc.usedCount++;
  res.json({message:`تم شحن ${rc.amount} ج`,balance:req.user.wallet});
});
app.get('/api/wallet', auth, (req,res)=>res.json({balance:req.user.wallet||0}));
app.post('/api/payments', auth, (req,res)=>{
  const {courseId,couponCode}=req.body;
  const c=courses.find(c=>c._id===courseId);
  if(!c) return res.status(400).json({message:'غير موجود'});
  if((req.user.enrolledCourses||[]).includes(courseId)) return res.status(400).json({message:'مشترك بالفعل'});
  let amount=c.discountPrice||c.price||0;
  if(couponCode){ const cp=coupons.find(c=>c.code===couponCode.toUpperCase()&&c.isActive&&c.usedCount<c.maxUses); if(cp){amount=cp.discountType==='percentage'?amount-(amount*cp.discountValue/100):amount-cp.discountValue;if(amount<0)amount=0;cp.usedCount++;} }
  if(amount>0&&(req.user.wallet||0)<amount) return res.status(400).json({message:'رصيد غير كافي'});
  if(amount>0) req.user.wallet-=amount;
  if(!req.user.enrolledCourses) req.user.enrolledCourses=[];
  req.user.enrolledCourses.push(courseId);
  payments.push({_id:uuidv4(),userId:req.user._id,courseId,amount,status:'approved',createdAt:new Date().toISOString()});
  res.json({message:'تم الاشتراك'});
});

// ====== UPLOAD (إصلاح) ======
app.post('/api/upload', upload.single('file'), (req,res)=>{
  console.log('Upload request received');
  console.log('File:', req.file);
  if(!req.file) return res.status(400).json({message:'لم يتم استلام ملف'});
  const fileUrl = '/uploads/' + req.file.filename;
  const fullUrl = 'http://localhost:4000/uploads/' + req.file.filename;
  console.log('File uploaded:', fullUrl);
  res.json({url:fileUrl, fullUrl:fullUrl, name:req.file.originalname, size:req.file.size});
});

// ADMIN CRUD
function makeCRUD(name, col){
  app.get('/api/admin/'+name, adminAuth, (req,res)=>res.json(col));
  app.post('/api/admin/'+name, adminAuth, (req,res)=>{ const it={...req.body,_id:uuidv4()}; col.push(it); res.status(201).json(it); });
  app.put('/api/admin/'+name+'/:id', adminAuth, (req,res)=>{ const i=col.findIndex(x=>x._id===req.params.id); if(i===-1) return res.status(404).json(); col[i]={...col[i],...req.body}; res.json(col[i]); });
  app.delete('/api/admin/'+name+'/:id', adminAuth, (req,res)=>{ col=col.filter(x=>x._id!==req.params.id); res.json({message:'تم'}); });
}
['grades','courses','units','lessons','exams','coupons','rechargeCodes'].forEach(n=>makeCRUD(n, eval(n)));

app.post('/api/admin/coupons/generate', adminAuth, (req,res)=>{
  const{count,discountType,discountValue,maxUses}=req.body; const g=[];
  for(let i=0;i<(parseInt(count)||1);i++){ const c={_id:uuidv4(),code:'CPN'+uuidv4().substring(0,8).toUpperCase(),discountType:discountType||'percentage',discountValue:Number(discountValue),maxUses:maxUses||100,usedCount:0,isActive:true}; coupons.push(c); g.push(c); }
  res.status(201).json(g);
});

app.get('/api/admin/analytics', adminAuth, (req,res)=>{
  const now=new Date(); const dl=[],dd=[];
  for(let i=6;i>=0;i--){ const d=new Date(now);d.setDate(d.getDate()-i);dl.push(d.toLocaleDateString('ar',{weekday:'short'}));dd.push(payments.filter(p=>new Date(p.createdAt).toDateString()===d.toDateString()).length); }
  res.json({totalUsers:users.length,totalCourses:courses.length,totalRevenue:payments.filter(p=>p.status==='approved').reduce((s,p)=>s+(p.amount||0),0),dailyRegistrations:{labels:dl,data:dd},userDistribution:{students:users.filter(u=>u.role==='student').length,parents:users.filter(u=>u.role==='parent').length,admins:users.filter(u=>u.role==='admin').length},browsers:[{name:'Chrome',value:45},{name:'Firefox',value:20},{name:'Safari',value:18},{name:'Edge',value:12},{name:'Other',value:5}],deviceTypes:[{name:'موبايل',value:60},{name:'كمبيوتر',value:30},{name:'تابلت',value:10}]});
});

app.get('/api/admin/users', adminAuth, (req,res)=>res.json(users.map(u=>{const{password,...r}=u;return{...r,deviceCount:devices.filter(d=>d.userId===u._id).length};})));
app.put('/api/admin/users/:id', adminAuth, (req,res)=>{ const u=users.find(u=>u._id===req.params.id); if(!u) return res.status(404).json(); Object.assign(u,req.body); const{password,...r}=u; res.json(r); });
app.delete('/api/admin/users/:id', adminAuth, (req,res)=>{ users=users.filter(u=>u._id!==req.params.id); res.json({message:'تم'}); });
app.post('/api/admin/wallet/add', adminAuth, (req,res)=>{ const{userId,amount}=req.body; const u=users.find(u=>u._id===userId); if(!u) return res.status(404).json(); u.wallet=(u.wallet||0)+Number(amount); res.json({message:'تم',wallet:u.wallet}); });
app.get('/api/admin/settings', adminAuth, (req,res)=>res.json(settings));
app.put('/api/admin/settings', adminAuth, (req,res)=>{ settings={...settings,...req.body}; res.json(settings); });

app.listen(4000, '0.0.0.0', ()=>console.log('✅ Server:4000\n🔑 admin@keroles.com / Admin@123'));
