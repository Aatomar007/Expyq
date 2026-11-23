from dotenv import load_dotenv
from pathlib import Path
ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, UploadFile, File, Form
from fastapi.responses import Response, HTMLResponse
from fastapi.responses import RedirectResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
from datetime import datetime, timezone, timedelta
from urllib.parse import quote
import os, uuid, logging, re, bcrypt, jwt, requests, asyncio, json
from cryptography.fernet import Fernet
from google_auth_oauthlib.flow import Flow

logger = logging.getLogger('server')
logging.basicConfig(level=logging.INFO)
client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]
app = FastAPI()
api = APIRouter(prefix='/api')

JWT_ALGORITHM = 'HS256'
STORAGE_BASE = (os.environ.get('INTEGRATION_PROXY_URL') or '').strip() or 'https://integrations.emergentagent.com'
STORAGE_URL = STORAGE_BASE.rstrip('/') + '/objstore/api/v1/storage'
APP_NAME = 'sarkari-pyq'
storage_key = None


DEFAULT_CATEGORIES = [
    ('teaching', 'Teaching Exams', 'शिक्षण परीक्षाएं', 'Graduation / B.Ed'),
    ('ssc', 'SSC Exams', 'एसएससी परीक्षाएं', '10+2 / Graduation'),
    ('upsc', 'UPSC & Civil Services', 'यूपीएससी और सिविल सेवा', 'Graduation'),
    ('state-civil', 'State Civil Services', 'राज्य सिविल सेवा', 'Graduation'),
    ('banking', 'Banking & Insurance', 'बैंकिंग और बीमा', 'Graduation'),
    ('railways', 'Railways (RRB)', 'रेलवे (आरआरबी)', '10th / 12th / Graduation'),
    ('defence', 'Defence & Police', 'रक्षा और पुलिस', '10th / 12th / Graduation'),
    ('school', 'Intermediate & Highschool', 'इंटरमीडिएट और हाईस्कूल', '10th / 12th'),
]

now_iso = lambda: datetime.now(timezone.utc).isoformat()


# ---------- storage ----------
def init_storage(force: bool = False):
    global storage_key
    if storage_key and not force:
        return storage_key
    resp = requests.post(f'{STORAGE_URL}/init', json={'emergent_key': os.environ['EMERGENT_LLM_KEY']}, timeout=30)
    resp.raise_for_status()
    storage_key = resp.json()['storage_key']
    return storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    resp = requests.put(f'{STORAGE_URL}/objects/{path}', headers={'X-Storage-Key': init_storage(), 'Content-Type': content_type}, data=data, timeout=180)
    if resp.status_code == 404:
        resp = requests.put(f'{STORAGE_URL}/objects/{path}', headers={'X-Storage-Key': init_storage(True), 'Content-Type': content_type}, data=data, timeout=180)
    resp.raise_for_status()
    return resp.json()


def get_object(path: str):
    resp = requests.get(f'{STORAGE_URL}/objects/{path}', headers={'X-Storage-Key': init_storage()}, timeout=90)
    resp.raise_for_status()
    return resp.content


# ---------- auth ----------
def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def verify_password(p: str, h: str) -> bool:
    return bcrypt.checkpw(p.encode(), h.encode())


def create_token(user_id: str, email: str) -> str:
    payload = {'sub': user_id, 'email': email, 'type': 'access', 'exp': datetime.now(timezone.utc) + timedelta(hours=12)}
    return jwt.encode(payload, os.environ['JWT_SECRET'], algorithm=JWT_ALGORITHM)


async def require_admin(request: Request) -> dict:
    header = request.headers.get('Authorization', '')
    token = header[7:] if header.startswith('Bearer ') else None
    if not token:
        raise HTTPException(401, 'Not authenticated')
    try:
        payload = jwt.decode(token, os.environ['JWT_SECRET'], algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, 'Session expired, please log in again')
    except jwt.InvalidTokenError:
        raise HTTPException(401, 'Invalid token')
    user = await db.users.find_one({'id': payload.get('sub')}, {'_id': 0, 'password_hash': 0})
    if not user or user.get('role') != 'admin':
        raise HTTPException(403, 'Admin access required')
    return user

# ---------- GOOGLE DRIVE OAUTH ----------

GOOGLE_SCOPES = [
    'https://www.googleapis.com/auth/drive'
]


def get_google_flow(state=None):
    client_id = os.environ.get('GOOGLE_CLIENT_ID')
    client_secret = os.environ.get('GOOGLE_CLIENT_SECRET')
    redirect_uri = os.environ.get('GOOGLE_REDIRECT_URI')

    if not client_id or not client_secret or not redirect_uri:
        raise RuntimeError('Google OAuth environment variables are missing')

    config = {
        'web': {
            'client_id': client_id,
            'client_secret': client_secret,
            'auth_uri': 'https://accounts.google.com/o/oauth2/auth',
            'token_uri': 'https://oauth2.googleapis.com/token',
            'redirect_uris': [redirect_uri]
        }
    }

    return Flow.from_client_config(
        config,
        scopes=GOOGLE_SCOPES,
        state=state,
        redirect_uri=redirect_uri
    )


def encrypt_google_token(token_json: str) -> str:
    key = os.environ.get('GOOGLE_TOKEN_ENCRYPTION_KEY')

    if not key:
        raise RuntimeError('Google token encryption key is missing')

    return Fernet(key.encode()).encrypt(
        token_json.encode()
    ).decode()


def decrypt_google_token(encrypted_token: str) -> str:
    key = os.environ.get('GOOGLE_TOKEN_ENCRYPTION_KEY')

    if not key:
        raise RuntimeError('Google token encryption key is missing')

    return Fernet(key.encode()).decrypt(
        encrypted_token.encode()
    ).decode()


@api.get('/google-drive/connect')
async def google_drive_connect(admin: dict = Depends(require_admin)):
    try:
        nonce = uuid.uuid4().hex

        state_payload = {
            'purpose': 'google_drive_connect',
            'admin_id': admin['id'],
            'nonce': nonce,
            'exp': datetime.now(timezone.utc) + timedelta(minutes=10)
        }

        state = jwt.encode(
            state_payload,
            os.environ['JWT_SECRET'],
            algorithm=JWT_ALGORITHM
        )

        await db.google_drive_states.insert_one({
            'nonce': nonce,
            'admin_id': admin['id'],
            'created_at': now_iso()
        })

        flow = get_google_flow(state=state)

        auth_url, _ = flow.authorization_url(
            access_type='offline',
            include_granted_scopes='true',
            prompt='consent'
        )

        return {'auth_url': auth_url}

    except Exception as e:
        logger.exception('Google Drive connection start failed')
        raise HTTPException(
            500,
            'Could not start Google Drive connection'
        )


@api.get('/google-drive/callback', response_class=HTMLResponse)
async def google_drive_callback(
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None
):
    if error:
        return HTMLResponse(
            '<h2>Google Drive connection was cancelled or denied.</h2>',
            status_code=400
        )

    if not code or not state:
        raise HTTPException(400, 'Missing Google OAuth code or state')

    try:
        payload = jwt.decode(
            state,
            os.environ['JWT_SECRET'],
            algorithms=[JWT_ALGORITHM]
        )

        if payload.get('purpose') != 'google_drive_connect':
            raise HTTPException(400, 'Invalid OAuth state')

        nonce = payload.get('nonce')
        admin_id = payload.get('admin_id')

        if not nonce or not admin_id:
            raise HTTPException(400, 'Invalid OAuth state')

        saved_state = await db.google_drive_states.find_one_and_delete({
            'nonce': nonce,
            'admin_id': admin_id
        })

        if not saved_state:
            raise HTTPException(
                400,
                'OAuth state expired or already used'
            )

        flow = get_google_flow(state=state)

        await asyncio.to_thread(
            flow.fetch_token,
            code=code
        )

        credentials_json = flow.credentials.to_json()

        encrypted_token = encrypt_google_token(
            credentials_json
        )

        await db.google_drive_auth.update_one(
            {'key': 'primary'},
            {
                '$set': {
                    'key': 'primary',
                    'admin_id': admin_id,
                    'encrypted_token': encrypted_token,
                    'connected_at': now_iso()
                }
            },
            upsert=True
        )

        return HTMLResponse("""
        <!DOCTYPE html>
        <html>
        <head>
            <title>ExPYQ Google Drive</title>
        </head>
        <body style="font-family:Arial;text-align:center;padding:50px">
            <h2>Google Drive Connected Successfully!</h2>
            <p>Your Google account has been connected to ExPYQ.</p>
            <p>You can close this window and return to Admin Panel.</p>
        </body>
        </html>
        """)

    except HTTPException:
        raise

    except jwt.InvalidTokenError:
        raise HTTPException(400, 'Invalid or expired OAuth state')

    except Exception:
        logger.exception('Google Drive OAuth callback failed')
        raise HTTPException(
            500,
            'Google Drive connection failed'
        )


class LoginIn(BaseModel):
    email: str
    password: str


@api.post('/auth/login')
async def login(payload: LoginIn, request: Request):
    email = payload.email.strip().lower()
    ident = email
    attempt = await db.login_attempts.find_one({'identifier': ident})
    if attempt and attempt.get('count', 0) >= 5 and attempt.get('locked_until', '') > now_iso():
        raise HTTPException(429, 'Too many failed attempts. Try again in 15 minutes.')
    user = await db.users.find_one({'email': email})
    if not user or not verify_password(payload.password, user['password_hash']):
        count = (attempt or {}).get('count', 0) + 1
        if attempt and attempt.get('locked_until', '') and attempt['locked_until'] <= now_iso():
            count = 1
        await db.login_attempts.update_one({'identifier': ident}, {'$set': {'count': count, 'locked_until': (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()}}, upsert=True)
        raise HTTPException(401, 'Invalid email or password')
    await db.login_attempts.delete_many({'identifier': ident})
    return {'token': create_token(user['id'], email), 'user': {'id': user['id'], 'email': email, 'name': user.get('name'), 'role': user['role']}}


@api.get('/auth/me')
async def me(user: dict = Depends(require_admin)):
    return user


# ---------- models ----------
class Category(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    slug: str
    name: str
    name_hi: str = ''
    eligibility: str = ''
    pinned: bool = False
    created_at: str = Field(default_factory=now_iso)


class CategoryIn(BaseModel):
    name: str
    name_hi: str = ''
    eligibility: str = ''
    pinned: bool = False


class Exam(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    category_id: str
    name: str
    name_hi: str = ''
    description: str = ''
    about: str = ''
    about_hi: str = ''
    conducting_body: str = ''
    official_website: str = ''
    created_at: str = Field(default_factory=now_iso)


class ExamIn(BaseModel):
    category_id: str
    name: str
    name_hi: str = ''
    description: str = ''
    about: str = ''
    about_hi: str = ''
    conducting_body: str = ''
    official_website: str = ''


class Paper(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    exam_id: str
    title: str
    year: int
    subject: str = 'General'
    language: str = 'English'
    about: str = ''
    file_path: str = ''
    file_name: str = ''
    file_size: int = 0
    official_url: str = ''
    created_at: str = Field(default_factory=now_iso)


class PaperUpdate(BaseModel):
    title: Optional[str] = None
    year: Optional[int] = None
    subject: Optional[str] = None
    language: Optional[str] = None
    about: Optional[str] = None
    official_url: Optional[str] = None


DEFAULT_SECTIONS = [
    ('Latest Jobs', 'नवीनतम नौकरियां'),
    ('Results', 'रिजल्ट'),
    ('Admit Cards', 'एडमिट कार्ड'),
]


class Section(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    name_hi: str = ''
    order: int = 0
    created_at: str = Field(default_factory=now_iso)


class SectionIn(BaseModel):
    name: str
    name_hi: str = ''
    order: int = 0


class PostLink(BaseModel):
    label: str
    url: str


class PostIn(BaseModel):
    section_id: str
    title: str
    title_hi: str = ''
    short_info: str = ''
    details: str = ''
    important_dates: str = ''
    application_fee: str = ''
    age_limit: str = ''
    vacancy: str = ''
    eligibility: str = ''
    exam_id: str = ''
    highlight: bool = False
    links: List[PostLink] = []


class Post(PostIn):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


def clean_links(links: List[PostLink]) -> list:
    out = []
    for link in links:
        if not link.label.strip() or not link.url.strip():
            continue
        if not re.match(r'^https?://', link.url.strip()):
            raise HTTPException(400, f'Link for "{link.label}" must start with http:// or https://')
        out.append({'label': link.label.strip(), 'url': link.url.strip()})
    return out


async def ensure_categories():
    if await db.categories.count_documents({}) == 0:
        await db.categories.insert_many([Category(slug=s, name=n, name_hi=h, eligibility=e).model_dump() for s, n, h, e in DEFAULT_CATEGORIES])
    await db.categories.delete_many({'slug': {'$in': ['latest-jobs', 'recent-exams']}, 'id': {'$nin': await db.exams.distinct('category_id')}})
    if await db.sections.count_documents({}) == 0:
        await db.sections.insert_many([Section(name=n, name_hi=h, order=i).model_dump() for i, (n, h) in enumerate(DEFAULT_SECTIONS)])


@api.get('/sitemap.xml')
async def sitemap(request: Request):
    base = f"https://{request.headers.get('x-forwarded-host') or request.headers.get('host')}"
    urls = [(f'{base}/', now_iso()[:10])]
    urls += [(f"{base}/category/{c['id']}", c['created_at'][:10]) async for c in db.categories.find({}, {'id': 1, 'created_at': 1})]
    latest = {p['_id']: p['last'] async for p in db.papers.aggregate([{'$group': {'_id': '$exam_id', 'last': {'$max': '$created_at'}}}])}
    urls += [(f"{base}/exam/{e['id']}", (latest.get(e['id']) or e['created_at'])[:10]) async for e in db.exams.find({}, {'id': 1, 'created_at': 1})]
    urls += [(f"{base}/post/{p['id']}", p['updated_at'][:10]) async for p in db.posts.find({}, {'id': 1, 'updated_at': 1})]
    body = ''.join(f'<url><loc>{u}</loc><lastmod>{d}</lastmod></url>' for u, d in urls)
    xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{body}</urlset>'
    return Response(content=xml, media_type='application/xml')


@api.get('/health')
async def health():
    return {'status': 'ok'}


# ---------- categories ----------
@api.get('/categories', response_model=List[Category])
async def categories():
    docs = await db.categories.find({}, {'_id': 0}).to_list(200)
    return sorted(docs, key=lambda c: (not c.get('pinned'), c['slug'] != 'latest-jobs', c['name'].lower()))


@api.post('/categories', response_model=Category)
async def create_category(payload: CategoryIn, _=Depends(require_admin)):
    obj = Category(slug=uuid.uuid4().hex[:8], **payload.model_dump())
    await db.categories.insert_one(obj.model_dump())
    return obj


@api.put('/categories/{item_id}', response_model=Category)
async def update_category(item_id: str, payload: CategoryIn, _=Depends(require_admin)):
    doc = await db.categories.find_one_and_update({'id': item_id}, {'$set': payload.model_dump()}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Category not found')
    return doc


@api.delete('/categories/{item_id}')
async def delete_category(item_id: str, _=Depends(require_admin)):
    exam_ids = [e['id'] async for e in db.exams.find({'category_id': item_id}, {'id': 1})]
    await db.papers.delete_many({'exam_id': {'$in': exam_ids}})
    await db.exams.delete_many({'category_id': item_id})
    await db.categories.delete_one({'id': item_id})
    return {'ok': True}


# ---------- exams ----------
@api.get('/exams', response_model=List[Exam])
async def exams(category_id: Optional[str] = None):
    query = {'category_id': category_id} if category_id else {}
    return await db.exams.find(query, {'_id': 0}).sort('name', 1).to_list(1000)


@api.get('/exams/{item_id}', response_model=Exam)
async def get_exam(item_id: str):
    doc = await db.exams.find_one({'id': item_id}, {'_id': 0})
    if not doc:
        raise HTTPException(404, 'Exam not found')
    return doc


@api.post('/exams', response_model=Exam)
async def create_exam(payload: ExamIn, _=Depends(require_admin)):
    obj = Exam(**payload.model_dump())
    await db.exams.insert_one(obj.model_dump())
    return obj


@api.put('/exams/{item_id}', response_model=Exam)
async def update_exam(item_id: str, payload: ExamIn, _=Depends(require_admin)):
    doc = await db.exams.find_one_and_update({'id': item_id}, {'$set': payload.model_dump()}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Exam not found')
    return doc


@api.delete('/exams/{item_id}')
async def delete_exam(item_id: str, _=Depends(require_admin)):
    await db.exams.delete_one({'id': item_id})
    await db.papers.delete_many({'exam_id': item_id})
    return {'ok': True}


# ---------- papers ----------
@api.get('/papers', response_model=List[Paper])
async def papers(q: Optional[str] = None, exam_id: Optional[str] = None, year: Optional[int] = None):
    query = {}
    if exam_id:
        query['exam_id'] = exam_id
    if year:
        query['year'] = year
    if q:
        rx = {'$regex': re.escape(q), '$options': 'i'}
        query['$or'] = [{'title': rx}, {'subject': rx}, {'about': rx}]
    return await db.papers.find(query, {'_id': 0}).sort('year', -1).to_list(2000)


def check_drive_url(url: str) -> str:
    url = url.strip()
    if not re.match(r'^https://(drive|docs)\.google\.com/', url) or not re.search(r'(/d/|[?&]id=)[\w-]{10,}', url):
        raise HTTPException(400, 'Please paste a valid Google Drive file link')
    return url


@api.post('/papers', response_model=Paper)
async def create_paper(
    exam_id: str = Form(...), title: str = Form(...), year: int = Form(...),
    subject: str = Form('General'), language: str = Form('English'), about: str = Form(''),
    drive_url: str = Form(''), file: Optional[UploadFile] = File(None), _=Depends(require_admin),
):
    if not await db.exams.find_one({'id': exam_id}):
        raise HTTPException(404, 'Exam not found')
    base = dict(exam_id=exam_id, title=title, year=year, subject=subject or 'General', language=language or 'English', about=about)
    if drive_url.strip():
        obj = Paper(**base, official_url=check_drive_url(drive_url))
        await db.papers.insert_one(obj.model_dump())
        return obj
    if not file:
        raise HTTPException(400, 'Add a Google Drive link or choose a PDF file')
    data = await file.read()
    if len(data) == 0:
        raise HTTPException(400, 'Empty file')
    if not data.startswith(b'%PDF'):
        raise HTTPException(400, 'Only PDF files are allowed')
    path = f'{APP_NAME}/papers/{exam_id}/{uuid.uuid4()}.pdf'
    try:
        result = await asyncio.to_thread(put_object, path, data, 'application/pdf')
    except Exception as e:
        logger.error(f'Upload failed: {e}')
        raise HTTPException(502, 'File upload failed, please try again')
    obj = Paper(**base, file_path=result['path'], file_name=file.filename or 'paper.pdf', file_size=len(data))
    await db.papers.insert_one(obj.model_dump())
    return obj


@api.put('/papers/{item_id}', response_model=Paper)
async def update_paper(item_id: str, payload: PaperUpdate, _=Depends(require_admin)):
    changes = {k: v for k, v in payload.model_dump().items() if v is not None}
    if 'official_url' in changes:
        if changes['official_url'].strip():
            changes['official_url'] = check_drive_url(changes['official_url'])
        else:
            changes.pop('official_url')
    doc = await db.papers.find_one_and_update({'id': item_id}, {'$set': changes}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Paper not found')
    return doc


@api.get('/papers/{item_id}/file')
async def paper_file(item_id: str, download: bool = False):
    doc = await db.papers.find_one({'id': item_id}, {'_id': 0})
    if not doc or not doc.get('file_path'):
        raise HTTPException(404, 'File not found')
    try:
        data = await asyncio.to_thread(get_object, doc['file_path'])
    except Exception as e:
        logger.error(f'Download failed: {e}')
        raise HTTPException(502, 'Could not fetch file')
    safe = re.sub(r'[^A-Za-z0-9._ -]+', '', f"{doc['title']} {doc['year']}").strip().replace(' ', '_') or 'paper'
    disp = 'attachment' if download else 'inline'
    return Response(content=data, media_type='application/pdf',
                    headers={'Content-Disposition': f"{disp}; filename=\"{safe}.pdf\"; filename*=UTF-8''{quote(safe)}.pdf"})


@api.delete('/papers/{item_id}')
async def delete_paper(item_id: str, _=Depends(require_admin)):
    await db.papers.delete_one({'id': item_id})
    return {'ok': True}


# ---------- sections & posts (jobs / results / admit cards) ----------
@api.get('/sections', response_model=List[Section])
async def sections():
    return await db.sections.find({}, {'_id': 0}).sort([('order', 1), ('created_at', 1)]).to_list(50)


@api.post('/sections', response_model=Section)
async def create_section(payload: SectionIn, _=Depends(require_admin)):
    obj = Section(**payload.model_dump())
    await db.sections.insert_one(obj.model_dump())
    return obj


@api.put('/sections/{item_id}', response_model=Section)
async def update_section(item_id: str, payload: SectionIn, _=Depends(require_admin)):
    doc = await db.sections.find_one_and_update({'id': item_id}, {'$set': payload.model_dump()}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Section not found')
    return doc


@api.delete('/sections/{item_id}')
async def delete_section(item_id: str, _=Depends(require_admin)):
    await db.posts.delete_many({'section_id': item_id})
    await db.sections.delete_one({'id': item_id})
    return {'ok': True}


POST_LIST_FIELDS = {'_id': 0, 'id': 1, 'section_id': 1, 'title': 1, 'title_hi': 1, 'short_info': 1, 'exam_id': 1, 'highlight': 1, 'created_at': 1, 'updated_at': 1}


@api.get('/posts')
async def posts(section_id: Optional[str] = None):
    query = {'section_id': section_id} if section_id else {}
    return await db.posts.find(query, POST_LIST_FIELDS).sort('created_at', -1).to_list(2000)


@api.get('/posts/{item_id}', response_model=Post)
async def get_post(item_id: str):
    doc = await db.posts.find_one({'id': item_id}, {'_id': 0})
    if not doc:
        raise HTTPException(404, 'Post not found')
    return doc


async def validate_post(payload: PostIn):
    if not await db.sections.find_one({'id': payload.section_id}):
        raise HTTPException(404, 'Section not found')
    if payload.exam_id and not await db.exams.find_one({'id': payload.exam_id}):
        raise HTTPException(400, 'Linked exam not found')


@api.post('/posts', response_model=Post)
async def create_post(payload: PostIn, _=Depends(require_admin)):
    await validate_post(payload)
    obj = Post(**{**payload.model_dump(), 'links': clean_links(payload.links)})
    await db.posts.insert_one(obj.model_dump())
    return obj


@api.put('/posts/{item_id}', response_model=Post)
async def update_post(item_id: str, payload: PostIn, _=Depends(require_admin)):
    await validate_post(payload)
    changes = {**payload.model_dump(), 'links': clean_links(payload.links), 'updated_at': now_iso()}
    doc = await db.posts.find_one_and_update({'id': item_id}, {'$set': changes}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Post not found')
    return doc


@api.delete('/posts/{item_id}')
async def delete_post(item_id: str, _=Depends(require_admin)):
    await db.posts.delete_one({'id': item_id})
    return {'ok': True}


class SiteSettings(BaseModel):
    whatsapp_url: str = ''
    telegram_url: str = ''


@api.get('/settings', response_model=SiteSettings)
async def get_settings():
    return await db.settings.find_one({'key': 'site'}, {'_id': 0}) or {}


@api.put('/settings', response_model=SiteSettings)
async def update_settings(payload: SiteSettings, _=Depends(require_admin)):
    for name, url in payload.model_dump().items():
        if url and not re.match(r'^https?://', url.strip()):
            raise HTTPException(400, f'{name.split("_")[0].title()} link must start with https://')
    await db.settings.update_one({'key': 'site'}, {'$set': {k: v.strip() for k, v in payload.model_dump().items()}}, upsert=True)
    return payload


@api.get('/bootstrap')
async def bootstrap():
    cats, exs, paps, secs, psts, sett = await asyncio.gather(categories(), exams(None), papers(None, None, None), sections(), posts(None), get_settings())
    return {'categories': cats, 'exams': exs, 'papers': paps, 'sections': secs, 'posts': psts, 'settings': SiteSettings(**sett).model_dump()}


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=False, allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','), allow_methods=['*'], allow_headers=['*'])


@app.on_event('startup')
async def startup():
    await db.users.create_index('email', unique=True)
    await db.login_attempts.create_index('identifier')
    for coll, field in [('papers', 'exam_id'), ('papers', 'created_at'), ('exams', 'category_id'), ('posts', 'section_id'), ('posts', 'created_at'), ('categories', 'id'), ('exams', 'id'), ('papers', 'id'), ('posts', 'id')]:
        await db[coll].create_index(field)
    await ensure_categories()
    email = os.environ['ADMIN_EMAIL'].lower()
    if not await db.users.find_one({'email': email}):
        await db.users.insert_one({'id': str(uuid.uuid4()), 'email': email, 'password_hash': hash_password(os.environ['ADMIN_PASSWORD']), 'name': 'Admin', 'role': 'admin', 'created_at': now_iso()})
    try:
        await asyncio.to_thread(init_storage)
        logger.info('Storage initialized')
    except Exception as e:
        logger.error(f'Storage init failed: {e}')


@app.on_event('shutdown')
async def shutdown():
    client.close()

DEFAULT_CATEGORIES = [
    ('teaching', 'Teaching Exams', 'शिक्षण परीक्षाएं', 'Graduation / B.Ed'),
    ('ssc', 'SSC Exams', 'एसएससी परीक्षाएं', '10+2 / Graduation'),
    ('upsc', 'UPSC & Civil Services', 'यूपीएससी और सिविल सेवा', 'Graduation'),
    ('state-civil', 'State Civil Services', 'राज्य सिविल सेवा', 'Graduation'),
    ('banking', 'Banking & Insurance', 'बैंकिंग और बीमा', 'Graduation'),
    ('railways', 'Railways (RRB)', 'रेलवे (आरआरबी)', '10th / 12th / Graduation'),
    ('defence', 'Defence & Police', 'रक्षा और पुलिस', '10th / 12th / Graduation'),
    ('school', 'Intermediate & Highschool', 'इंटरमीडिएट और हाईस्कूल', '10th / 12th'),
]

now_iso = lambda: datetime.now(timezone.utc).isoformat()


# ---------- storage ----------
def init_storage(force: bool = False):
    global storage_key
    if storage_key and not force:
        return storage_key
    resp = requests.post(f'{STORAGE_URL}/init', json={'emergent_key': os.environ['EMERGENT_LLM_KEY']}, timeout=30)
    resp.raise_for_status()
    storage_key = resp.json()['storage_key']
    return storage_key


def put_object(path: str, data: bytes, content_type: str) -> dict:
    resp = requests.put(f'{STORAGE_URL}/objects/{path}', headers={'X-Storage-Key': init_storage(), 'Content-Type': content_type}, data=data, timeout=180)
    if resp.status_code == 404:
        resp = requests.put(f'{STORAGE_URL}/objects/{path}', headers={'X-Storage-Key': init_storage(True), 'Content-Type': content_type}, data=data, timeout=180)
    resp.raise_for_status()
    return resp.json()


def get_object(path: str):
    resp = requests.get(f'{STORAGE_URL}/objects/{path}', headers={'X-Storage-Key': init_storage()}, timeout=90)
    resp.raise_for_status()
    return resp.content


# ---------- auth ----------
def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def verify_password(p: str, h: str) -> bool:
    return bcrypt.checkpw(p.encode(), h.encode())


def create_token(user_id: str, email: str) -> str:
    payload = {'sub': user_id, 'email': email, 'type': 'access', 'exp': datetime.now(timezone.utc) + timedelta(hours=12)}
    return jwt.encode(payload, os.environ['JWT_SECRET'], algorithm=JWT_ALGORITHM)


async def require_admin(request: Request) -> dict:
    header = request.headers.get('Authorization', '')
    token = header[7:] if header.startswith('Bearer ') else None
    if not token:
        raise HTTPException(401, 'Not authenticated')
    try:
        payload = jwt.decode(token, os.environ['JWT_SECRET'], algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, 'Session expired, please log in again')
    except jwt.InvalidTokenError:
        raise HTTPException(401, 'Invalid token')
    user = await db.users.find_one({'id': payload.get('sub')}, {'_id': 0, 'password_hash': 0})
    if not user or user.get('role') != 'admin':
        raise HTTPException(403, 'Admin access required')
    return user


class LoginIn(BaseModel):
    email: str
    password: str


@api.post('/auth/login')
async def login(payload: LoginIn, request: Request):
    email = payload.email.strip().lower()
    ident = email
    attempt = await db.login_attempts.find_one({'identifier': ident})
    if attempt and attempt.get('count', 0) >= 5 and attempt.get('locked_until', '') > now_iso():
        raise HTTPException(429, 'Too many failed attempts. Try again in 15 minutes.')
    user = await db.users.find_one({'email': email})
    if not user or not verify_password(payload.password, user['password_hash']):
        count = (attempt or {}).get('count', 0) + 1
        if attempt and attempt.get('locked_until', '') and attempt['locked_until'] <= now_iso():
            count = 1
        await db.login_attempts.update_one({'identifier': ident}, {'$set': {'count': count, 'locked_until': (datetime.now(timezone.utc) + timedelta(minutes=15)).isoformat()}}, upsert=True)
        raise HTTPException(401, 'Invalid email or password')
    await db.login_attempts.delete_many({'identifier': ident})
    return {'token': create_token(user['id'], email), 'user': {'id': user['id'], 'email': email, 'name': user.get('name'), 'role': user['role']}}


@api.get('/auth/me')
async def me(user: dict = Depends(require_admin)):
    return user


# ---------- models ----------
class Category(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    slug: str
    name: str
    name_hi: str = ''
    eligibility: str = ''
    pinned: bool = False
    created_at: str = Field(default_factory=now_iso)


class CategoryIn(BaseModel):
    name: str
    name_hi: str = ''
    eligibility: str = ''
    pinned: bool = False


class Exam(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    category_id: str
    name: str
    name_hi: str = ''
    description: str = ''
    about: str = ''
    about_hi: str = ''
    conducting_body: str = ''
    official_website: str = ''
    created_at: str = Field(default_factory=now_iso)


class ExamIn(BaseModel):
    category_id: str
    name: str
    name_hi: str = ''
    description: str = ''
    about: str = ''
    about_hi: str = ''
    conducting_body: str = ''
    official_website: str = ''


class Paper(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    exam_id: str
    title: str
    year: int
    subject: str = 'General'
    language: str = 'English'
    about: str = ''
    file_path: str = ''
    file_name: str = ''
    file_size: int = 0
    official_url: str = ''
    created_at: str = Field(default_factory=now_iso)


class PaperUpdate(BaseModel):
    title: Optional[str] = None
    year: Optional[int] = None
    subject: Optional[str] = None
    language: Optional[str] = None
    about: Optional[str] = None
    official_url: Optional[str] = None


DEFAULT_SECTIONS = [
    ('Latest Jobs', 'नवीनतम नौकरियां'),
    ('Results', 'रिजल्ट'),
    ('Admit Cards', 'एडमिट कार्ड'),
]


class Section(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    name_hi: str = ''
    order: int = 0
    created_at: str = Field(default_factory=now_iso)


class SectionIn(BaseModel):
    name: str
    name_hi: str = ''
    order: int = 0


class PostLink(BaseModel):
    label: str
    url: str


class PostIn(BaseModel):
    section_id: str
    title: str
    title_hi: str = ''
    short_info: str = ''
    details: str = ''
    important_dates: str = ''
    application_fee: str = ''
    age_limit: str = ''
    vacancy: str = ''
    eligibility: str = ''
    exam_id: str = ''
    highlight: bool = False
    links: List[PostLink] = []


class Post(PostIn):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


def clean_links(links: List[PostLink]) -> list:
    out = []
    for link in links:
        if not link.label.strip() or not link.url.strip():
            continue
        if not re.match(r'^https?://', link.url.strip()):
            raise HTTPException(400, f'Link for "{link.label}" must start with http:// or https://')
        out.append({'label': link.label.strip(), 'url': link.url.strip()})
    return out


async def ensure_categories():
    if await db.categories.count_documents({}) == 0:
        await db.categories.insert_many([Category(slug=s, name=n, name_hi=h, eligibility=e).model_dump() for s, n, h, e in DEFAULT_CATEGORIES])
    await db.categories.delete_many({'slug': {'$in': ['latest-jobs', 'recent-exams']}, 'id': {'$nin': await db.exams.distinct('category_id')}})
    if await db.sections.count_documents({}) == 0:
        await db.sections.insert_many([Section(name=n, name_hi=h, order=i).model_dump() for i, (n, h) in enumerate(DEFAULT_SECTIONS)])


@api.get('/sitemap.xml')
async def sitemap(request: Request):
    base = f"https://{request.headers.get('x-forwarded-host') or request.headers.get('host')}"
    urls = [(f'{base}/', now_iso()[:10])]
    urls += [(f"{base}/category/{c['id']}", c['created_at'][:10]) async for c in db.categories.find({}, {'id': 1, 'created_at': 1})]
    latest = {p['_id']: p['last'] async for p in db.papers.aggregate([{'$group': {'_id': '$exam_id', 'last': {'$max': '$created_at'}}}])}
    urls += [(f"{base}/exam/{e['id']}", (latest.get(e['id']) or e['created_at'])[:10]) async for e in db.exams.find({}, {'id': 1, 'created_at': 1})]
    urls += [(f"{base}/post/{p['id']}", p['updated_at'][:10]) async for p in db.posts.find({}, {'id': 1, 'updated_at': 1})]
    body = ''.join(f'<url><loc>{u}</loc><lastmod>{d}</lastmod></url>' for u, d in urls)
    xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{body}</urlset>'
    return Response(content=xml, media_type='application/xml')


@api.get('/health')
async def health():
    return {'status': 'ok'}


# ---------- categories ----------
@api.get('/categories', response_model=List[Category])
async def categories():
    docs = await db.categories.find({}, {'_id': 0}).to_list(200)
    return sorted(docs, key=lambda c: (not c.get('pinned'), c['slug'] != 'latest-jobs', c['name'].lower()))


@api.post('/categories', response_model=Category)
async def create_category(payload: CategoryIn, _=Depends(require_admin)):
    obj = Category(slug=uuid.uuid4().hex[:8], **payload.model_dump())
    await db.categories.insert_one(obj.model_dump())
    return obj


@api.put('/categories/{item_id}', response_model=Category)
async def update_category(item_id: str, payload: CategoryIn, _=Depends(require_admin)):
    doc = await db.categories.find_one_and_update({'id': item_id}, {'$set': payload.model_dump()}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Category not found')
    return doc


@api.delete('/categories/{item_id}')
async def delete_category(item_id: str, _=Depends(require_admin)):
    exam_ids = [e['id'] async for e in db.exams.find({'category_id': item_id}, {'id': 1})]
    await db.papers.delete_many({'exam_id': {'$in': exam_ids}})
    await db.exams.delete_many({'category_id': item_id})
    await db.categories.delete_one({'id': item_id})
    return {'ok': True}


# ---------- exams ----------
@api.get('/exams', response_model=List[Exam])
async def exams(category_id: Optional[str] = None):
    query = {'category_id': category_id} if category_id else {}
    return await db.exams.find(query, {'_id': 0}).sort('name', 1).to_list(1000)


@api.get('/exams/{item_id}', response_model=Exam)
async def get_exam(item_id: str):
    doc = await db.exams.find_one({'id': item_id}, {'_id': 0})
    if not doc:
        raise HTTPException(404, 'Exam not found')
    return doc


@api.post('/exams', response_model=Exam)
async def create_exam(payload: ExamIn, _=Depends(require_admin)):
    obj = Exam(**payload.model_dump())
    await db.exams.insert_one(obj.model_dump())
    return obj


@api.put('/exams/{item_id}', response_model=Exam)
async def update_exam(item_id: str, payload: ExamIn, _=Depends(require_admin)):
    doc = await db.exams.find_one_and_update({'id': item_id}, {'$set': payload.model_dump()}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Exam not found')
    return doc


@api.delete('/exams/{item_id}')
async def delete_exam(item_id: str, _=Depends(require_admin)):
    await db.exams.delete_one({'id': item_id})
    await db.papers.delete_many({'exam_id': item_id})
    return {'ok': True}


# ---------- papers ----------
@api.get('/papers', response_model=List[Paper])
async def papers(q: Optional[str] = None, exam_id: Optional[str] = None, year: Optional[int] = None):
    query = {}
    if exam_id:
        query['exam_id'] = exam_id
    if year:
        query['year'] = year
    if q:
        rx = {'$regex': re.escape(q), '$options': 'i'}
        query['$or'] = [{'title': rx}, {'subject': rx}, {'about': rx}]
    return await db.papers.find(query, {'_id': 0}).sort('year', -1).to_list(2000)


def check_drive_url(url: str) -> str:
    url = url.strip()
    if not re.match(r'^https://(drive|docs)\.google\.com/', url) or not re.search(r'(/d/|[?&]id=)[\w-]{10,}', url):
        raise HTTPException(400, 'Please paste a valid Google Drive file link')
    return url


@api.post('/papers', response_model=Paper)
async def create_paper(
    exam_id: str = Form(...), title: str = Form(...), year: int = Form(...),
    subject: str = Form('General'), language: str = Form('English'), about: str = Form(''),
    drive_url: str = Form(''), file: Optional[UploadFile] = File(None), _=Depends(require_admin),
):
    if not await db.exams.find_one({'id': exam_id}):
        raise HTTPException(404, 'Exam not found')
    base = dict(exam_id=exam_id, title=title, year=year, subject=subject or 'General', language=language or 'English', about=about)
    if drive_url.strip():
        obj = Paper(**base, official_url=check_drive_url(drive_url))
        await db.papers.insert_one(obj.model_dump())
        return obj
    if not file:
        raise HTTPException(400, 'Add a Google Drive link or choose a PDF file')
    data = await file.read()
    if len(data) == 0:
        raise HTTPException(400, 'Empty file')
    if not data.startswith(b'%PDF'):
        raise HTTPException(400, 'Only PDF files are allowed')
    path = f'{APP_NAME}/papers/{exam_id}/{uuid.uuid4()}.pdf'
    try:
        result = await asyncio.to_thread(put_object, path, data, 'application/pdf')
    except Exception as e:
        logger.error(f'Upload failed: {e}')
        raise HTTPException(502, 'File upload failed, please try again')
    obj = Paper(**base, file_path=result['path'], file_name=file.filename or 'paper.pdf', file_size=len(data))
    await db.papers.insert_one(obj.model_dump())
    return obj


@api.put('/papers/{item_id}', response_model=Paper)
async def update_paper(item_id: str, payload: PaperUpdate, _=Depends(require_admin)):
    changes = {k: v for k, v in payload.model_dump().items() if v is not None}
    if 'official_url' in changes:
        if changes['official_url'].strip():
            changes['official_url'] = check_drive_url(changes['official_url'])
        else:
            changes.pop('official_url')
    doc = await db.papers.find_one_and_update({'id': item_id}, {'$set': changes}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Paper not found')
    return doc


@api.get('/papers/{item_id}/file')
async def paper_file(item_id: str, download: bool = False):
    doc = await db.papers.find_one({'id': item_id}, {'_id': 0})
    if not doc or not doc.get('file_path'):
        raise HTTPException(404, 'File not found')
    try:
        data = await asyncio.to_thread(get_object, doc['file_path'])
    except Exception as e:
        logger.error(f'Download failed: {e}')
        raise HTTPException(502, 'Could not fetch file')
    safe = re.sub(r'[^A-Za-z0-9._ -]+', '', f"{doc['title']} {doc['year']}").strip().replace(' ', '_') or 'paper'
    disp = 'attachment' if download else 'inline'
    return Response(content=data, media_type='application/pdf',
                    headers={'Content-Disposition': f"{disp}; filename=\"{safe}.pdf\"; filename*=UTF-8''{quote(safe)}.pdf"})


@api.delete('/papers/{item_id}')
async def delete_paper(item_id: str, _=Depends(require_admin)):
    await db.papers.delete_one({'id': item_id})
    return {'ok': True}


# ---------- sections & posts (jobs / results / admit cards) ----------
@api.get('/sections', response_model=List[Section])
async def sections():
    return await db.sections.find({}, {'_id': 0}).sort([('order', 1), ('created_at', 1)]).to_list(50)


@api.post('/sections', response_model=Section)
async def create_section(payload: SectionIn, _=Depends(require_admin)):
    obj = Section(**payload.model_dump())
    await db.sections.insert_one(obj.model_dump())
    return obj


@api.put('/sections/{item_id}', response_model=Section)
async def update_section(item_id: str, payload: SectionIn, _=Depends(require_admin)):
    doc = await db.sections.find_one_and_update({'id': item_id}, {'$set': payload.model_dump()}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Section not found')
    return doc


@api.delete('/sections/{item_id}')
async def delete_section(item_id: str, _=Depends(require_admin)):
    await db.posts.delete_many({'section_id': item_id})
    await db.sections.delete_one({'id': item_id})
    return {'ok': True}


POST_LIST_FIELDS = {'_id': 0, 'id': 1, 'section_id': 1, 'title': 1, 'title_hi': 1, 'short_info': 1, 'exam_id': 1, 'highlight': 1, 'created_at': 1, 'updated_at': 1}


@api.get('/posts')
async def posts(section_id: Optional[str] = None):
    query = {'section_id': section_id} if section_id else {}
    return await db.posts.find(query, POST_LIST_FIELDS).sort('created_at', -1).to_list(2000)


@api.get('/posts/{item_id}', response_model=Post)
async def get_post(item_id: str):
    doc = await db.posts.find_one({'id': item_id}, {'_id': 0})
    if not doc:
        raise HTTPException(404, 'Post not found')
    return doc


async def validate_post(payload: PostIn):
    if not await db.sections.find_one({'id': payload.section_id}):
        raise HTTPException(404, 'Section not found')
    if payload.exam_id and not await db.exams.find_one({'id': payload.exam_id}):
        raise HTTPException(400, 'Linked exam not found')


@api.post('/posts', response_model=Post)
async def create_post(payload: PostIn, _=Depends(require_admin)):
    await validate_post(payload)
    obj = Post(**{**payload.model_dump(), 'links': clean_links(payload.links)})
    await db.posts.insert_one(obj.model_dump())
    return obj


@api.put('/posts/{item_id}', response_model=Post)
async def update_post(item_id: str, payload: PostIn, _=Depends(require_admin)):
    await validate_post(payload)
    changes = {**payload.model_dump(), 'links': clean_links(payload.links), 'updated_at': now_iso()}
    doc = await db.posts.find_one_and_update({'id': item_id}, {'$set': changes}, projection={'_id': 0}, return_document=True)
    if not doc:
        raise HTTPException(404, 'Post not found')
    return doc


@api.delete('/posts/{item_id}')
async def delete_post(item_id: str, _=Depends(require_admin)):
    await db.posts.delete_one({'id': item_id})
    return {'ok': True}


class SiteSettings(BaseModel):
    whatsapp_url: str = ''
    telegram_url: str = ''


@api.get('/settings', response_model=SiteSettings)
async def get_settings():
    return await db.settings.find_one({'key': 'site'}, {'_id': 0}) or {}


@api.put('/settings', response_model=SiteSettings)
async def update_settings(payload: SiteSettings, _=Depends(require_admin)):
    for name, url in payload.model_dump().items():
        if url and not re.match(r'^https?://', url.strip()):
            raise HTTPException(400, f'{name.split("_")[0].title()} link must start with https://')
    await db.settings.update_one({'key': 'site'}, {'$set': {k: v.strip() for k, v in payload.model_dump().items()}}, upsert=True)
    return payload


@api.get('/bootstrap')
async def bootstrap():
    cats, exs, paps, secs, psts, sett = await asyncio.gather(categories(), exams(None), papers(None, None, None), sections(), posts(None), get_settings())
    return {'categories': cats, 'exams': exs, 'papers': paps, 'sections': secs, 'posts': psts, 'settings': SiteSettings(**sett).model_dump()}


app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=False, allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','), allow_methods=['*'], allow_headers=['*'])


@app.on_event('startup')
async def startup():
    await db.users.create_index('email', unique=True)
    await db.login_attempts.create_index('identifier')
    for coll, field in [('papers', 'exam_id'), ('papers', 'created_at'), ('exams', 'category_id'), ('posts', 'section_id'), ('posts', 'created_at'), ('categories', 'id'), ('exams', 'id'), ('papers', 'id'), ('posts', 'id')]:
        await db[coll].create_index(field)
    await ensure_categories()
    email = os.environ['ADMIN_EMAIL'].lower()
    if not await db.users.find_one({'email': email}):
        await db.users.insert_one({'id': str(uuid.uuid4()), 'email': email, 'password_hash': hash_password(os.environ['ADMIN_PASSWORD']), 'name': 'Admin', 'role': 'admin', 'created_at': now_iso()})
    try:
        await asyncio.to_thread(init_storage)
        logger.info('Storage initialized')
    except Exception as e:
        logger.error(f'Storage init failed: {e}')


@app.on_event('shutdown')
async def shutdown():
    client.close()
