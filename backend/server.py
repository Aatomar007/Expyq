
from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import uuid
import logging
import re
import unicodedata
import bcrypt
import jwt
import requests
import asyncio
import json
import io
import html

from urllib.parse import quote
from datetime import datetime, timezone, timedelta
from typing import List, Optional

from fastapi import (
    FastAPI, APIRouter, HTTPException, Depends,
    Request, UploadFile, File, Form
)
from fastapi.responses import Response, HTMLResponse
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.gzip import GZipMiddleware

from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, ConfigDict

from cryptography.fernet import Fernet
from google_auth_oauthlib.flow import Flow
from google.oauth2.credentials import Credentials
from google.auth.transport.requests import Request as GoogleRequest
from googleapiclient.discovery import build
from googleapiclient.http import (
    MediaIoBaseUpload,
    MediaIoBaseDownload
)

# --------------------------------------------------
# CONFIGURATION
# --------------------------------------------------

logger = logging.getLogger('server')
logging.basicConfig(level=logging.INFO)

client = AsyncIOMotorClient(
    os.environ['MONGO_URL'],
    serverSelectionTimeoutMS=10000
)

db = client[os.environ['DB_NAME']]

app = FastAPI()
api = APIRouter(prefix='/api')


async def check_database_connection():
    try:
        await db.command('ping')
    except Exception as exc:
        logger.exception('Database health check failed')
        raise HTTPException(
            status_code=503,
            detail='Database unavailable'
        ) from exc


@app.api_route('/', methods=['GET', 'HEAD'])
async def root_health():
    await check_database_connection()
    return {'service': 'ExPYQ API', 'status': 'ok'}

app.add_middleware(
    GZipMiddleware,
    minimum_size=1000
)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=False,
    allow_origins=os.environ.get(
        'CORS_ORIGINS', '*'
    ).split(','),
    allow_methods=['*'],
    allow_headers=['*']
)

JWT_ALGORITHM = 'HS256'

STORAGE_BASE = (
    os.environ.get('INTEGRATION_PROXY_URL') or ''
).strip() or 'https://integrations.emergentagent.com'

STORAGE_URL = (
    STORAGE_BASE.rstrip('/') +
    '/objstore/api/v1/storage'
)

APP_NAME = 'sarkari-pyq'
storage_key = None

SITE_URL = 'https://www.expyq.in'

DEFAULT_CATEGORIES = [
    ('teaching', 'Teaching Exams', 'शिक्षण परीक्षाएं', 'Graduation / B.Ed'),
    ('ssc', 'SSC Exams', 'एसएससी परीक्षाएं', '10+2 / Graduation'),
    ('upsc', 'UPSC & Civil Services', 'यूपीएससी और सिविल सेवा', 'Graduation'),
    ('state-civil', 'State Civil Services', 'राज्य सिविल सेवा', 'Graduation'),
    ('banking', 'Banking & Insurance', 'बैंकिंग और बीमा', 'Graduation'),
    ('railways', 'Railways (RRB)', 'रेलवे (आरआरबी)', '10th / 12th / Graduation'),
    ('defence', 'Defence & Police', 'रक्षा और पुलिस', '10th / 12th / Graduation'),
    ('school', 'Intermediate & Highschool', 'इंटरमीडिएट और हाईस्कूल', '10th / 12th')
]

DEFAULT_SECTIONS = [
    ('Latest Jobs', 'नवीनतम नौकरियां'),
    ('Results', 'रिजल्ट'),
    ('Admit Cards', 'एडमिट कार्ड')
]


def now_iso():
    return datetime.now(timezone.utc).isoformat()


# --------------------------------------------------
# STORAGE
# --------------------------------------------------

def init_storage(force=False):
    global storage_key

    if storage_key and not force:
        return storage_key

    response = requests.post(
        f'{STORAGE_URL}/init',
        json={
            'emergent_key': os.environ['EMERGENT_LLM_KEY']
        },
        timeout=30
    )

    response.raise_for_status()
    storage_key = response.json()['storage_key']

    return storage_key


def put_object(path: str, data: bytes, content_type: str):
    response = requests.put(
        f'{STORAGE_URL}/objects/{path}',
        headers={
            'X-Storage-Key': init_storage(),
            'Content-Type': content_type
        },
        data=data,
        timeout=180
    )

    if response.status_code == 404:
        response = requests.put(
            f'{STORAGE_URL}/objects/{path}',
            headers={
                'X-Storage-Key': init_storage(True),
                'Content-Type': content_type
            },
            data=data,
            timeout=180
        )

    response.raise_for_status()
    return response.json()


def get_object(path: str):
    response = requests.get(
        f'{STORAGE_URL}/objects/{path}',
        headers={'X-Storage-Key': init_storage()},
        timeout=90
    )

    response.raise_for_status()
    return response.content


# --------------------------------------------------
# AUTHENTICATION
# --------------------------------------------------

def hash_password(password: str):
    return bcrypt.hashpw(
        password.encode(),
        bcrypt.gensalt()
    ).decode()


def verify_password(password: str, password_hash: str):
    try:
        return bcrypt.checkpw(
            password.encode(),
            password_hash.encode()
        )
    except (ValueError, TypeError):
        return False


def create_token(user_id: str, email: str):
    payload = {
        'sub': user_id,
        'email': email,
        'type': 'access',
        'exp': datetime.now(timezone.utc) + timedelta(hours=12)
    }

    return jwt.encode(
        payload,
        os.environ['JWT_SECRET'],
        algorithm=JWT_ALGORITHM
    )


async def require_admin(request: Request):
    header = request.headers.get('Authorization', '')
    token = (
        header[7:]
        if header.startswith('Bearer ')
        else None
    )

    if not token:
        raise HTTPException(401, 'Not authenticated')

    try:
        payload = jwt.decode(
            token,
            os.environ['JWT_SECRET'],
            algorithms=[JWT_ALGORITHM]
        )

        if payload.get('type') != 'access':
            raise HTTPException(401, 'Invalid token')

    except jwt.ExpiredSignatureError:
        raise HTTPException(
            401,
            'Session expired, please log in again'
        )

    except jwt.InvalidTokenError:
        raise HTTPException(401, 'Invalid token')

    user = await db.users.find_one(
        {'id': payload.get('sub')},
        {'_id': 0, 'password_hash': 0}
    )

    if not user or user.get('role') != 'admin':
        raise HTTPException(403, 'Admin access required')

    return user


# --------------------------------------------------
# GOOGLE DRIVE OAUTH
# --------------------------------------------------

GOOGLE_SCOPES = [
    'https://www.googleapis.com/auth/drive'
]


def get_google_flow(state=None):
    client_id = os.environ.get('GOOGLE_CLIENT_ID')
    client_secret = os.environ.get('GOOGLE_CLIENT_SECRET')
    redirect_uri = os.environ.get('GOOGLE_REDIRECT_URI')

    if not client_id or not client_secret or not redirect_uri:
        raise RuntimeError(
            'Google OAuth environment variables are missing'
        )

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


def encrypt_google_token(token_json: str):
    key = os.environ.get('GOOGLE_TOKEN_ENCRYPTION_KEY')

    if not key:
        raise RuntimeError(
            'Google token encryption key is missing'
        )

    return Fernet(key.encode()).encrypt(
        token_json.encode()
    ).decode()


def decrypt_google_token(encrypted_token: str):
    key = os.environ.get('GOOGLE_TOKEN_ENCRYPTION_KEY')

    if not key:
        raise RuntimeError(
            'Google token encryption key is missing'
        )

    return Fernet(key.encode()).decrypt(
        encrypted_token.encode()
    ).decode()


async def get_google_credentials():
    record = await db.google_drive_auth.find_one(
        {'key': 'primary'}
    )

    if not record or not record.get('encrypted_token'):
        raise HTTPException(
            503,
            'Google Drive is not connected. Please connect it first.'
        )

    try:
        token_json = decrypt_google_token(
            record['encrypted_token']
        )

        token_info = json.loads(token_json)

        credentials = Credentials.from_authorized_user_info(
            token_info,
            scopes=GOOGLE_SCOPES
        )

        if credentials.expired and credentials.refresh_token:
            await asyncio.to_thread(
                credentials.refresh,
                GoogleRequest()
            )

            encrypted = encrypt_google_token(
                credentials.to_json()
            )

            await db.google_drive_auth.update_one(
                {'key': 'primary'},
                {'$set': {'encrypted_token': encrypted}}
            )

        return credentials

    except HTTPException:
        raise

    except Exception:
        logger.exception('Google Drive credentials error')

        raise HTTPException(
            503,
            'Google Drive authentication failed. Please reconnect Google Drive.'
        )


def upload_pdf_to_drive(
    credentials,
    data: bytes,
    filename: str
):
    folder_id = os.environ.get('GOOGLE_DRIVE_FOLDER_ID')

    if not folder_id:
        raise RuntimeError(
            'GOOGLE_DRIVE_FOLDER_ID is missing'
        )

    if not data or not data.startswith(b'%PDF'):
        raise ValueError('Invalid or empty PDF file')

    service = build(
        'drive',
        'v3',
        credentials=credentials,
        cache_discovery=False
    )

    safe_filename = re.sub(
        r'[^\w.\- ]',
        '_',
        filename or 'paper.pdf'
    )

    media = MediaIoBaseUpload(
        io.BytesIO(data),
        mimetype='application/pdf',
        resumable=True,
        chunksize=5 * 1024 * 1024
    )

    result = service.files().create(
        body={
            'name': safe_filename,
            'mimeType': 'application/pdf',
            'parents': [folder_id]
        },
        media_body=media,
        fields='id,name,size,webViewLink,mimeType'
    ).execute()

    if not result.get('id'):
        raise RuntimeError(
            'Google Drive did not return a file ID'
        )

    return result


def download_drive_file(credentials, file_id: str):
    service = build(
        'drive',
        'v3',
        credentials=credentials,
        cache_discovery=False
    )

    request = service.files().get_media(
        fileId=file_id
    )

    output = io.BytesIO()
    downloader = MediaIoBaseDownload(
        output,
        request
    )

    done = False

    while not done:
        _, done = downloader.next_chunk()

    return output.getvalue()


# --------------------------------------------------
# GOOGLE DRIVE ROUTES
# --------------------------------------------------

@api.get('/google-drive/status')
async def google_drive_status(
    user=Depends(require_admin)
):
    record = await db.google_drive_auth.find_one(
        {'key': 'primary'},
        {'_id': 0, 'key': 1}
    )

    return {
        'connected': bool(record)
    }


@api.get('/google-drive/connect')
async def google_drive_connect(
    admin: dict = Depends(require_admin)
):
    try:
        nonce = uuid.uuid4().hex

        state_payload = {
            'purpose': 'google_drive_connect',
            'admin_id': admin['id'],
            'nonce': nonce,
            'exp': datetime.now(timezone.utc) + timedelta(minutes=15)
        }

        state = jwt.encode(
            state_payload,
            os.environ['JWT_SECRET'],
            algorithm=JWT_ALGORITHM
        )

        flow = get_google_flow(state=state)

        auth_url, _ = flow.authorization_url(
            access_type='offline',
            include_granted_scopes='true',
            prompt='consent',
            code_challenge_method='S256'
        )

        await db.google_drive_states.update_one(
            {'nonce': nonce},
            {
                '$set': {
                    'nonce': nonce,
                    'admin_id': admin['id'],
                    'code_verifier': flow.code_verifier,
                    'created_at': now_iso()
                }
            },
            upsert=True
        )

        return {'auth_url': auth_url}

    except Exception:
        logger.exception(
            'Google Drive connection start failed'
        )

        raise HTTPException(
            500,
            'Could not start Google Drive connection'
        )


@api.get(
    '/google-drive/callback',
    response_class=HTMLResponse
)
async def google_drive_callback(
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None
):
    if error:
        return HTMLResponse(
            '<h2>Google Drive permission was denied or cancelled.</h2>',
            status_code=400
        )

    if not code or not state:
        return HTMLResponse(
            '<h2>Missing Google OAuth code or state. Please reconnect.</h2>',
            status_code=400
        )

    try:
        payload = jwt.decode(
            state,
            os.environ['JWT_SECRET'],
            algorithms=[JWT_ALGORITHM]
        )

        if payload.get('purpose') != 'google_drive_connect':
            raise ValueError('Invalid OAuth purpose')

        admin_id = payload.get('admin_id')
        nonce = payload.get('nonce')

        if not admin_id or not nonce:
            raise ValueError('Invalid OAuth state')

        saved_state = await db.google_drive_states.find_one_and_delete(
            {
                'nonce': nonce,
                'admin_id': admin_id
            }
        )

        if not saved_state or not saved_state.get('code_verifier'):
            raise ValueError(
                'OAuth code verifier missing or expired'
            )

        flow = get_google_flow(state=state)
        flow.code_verifier = saved_state['code_verifier']

        await asyncio.to_thread(
            flow.fetch_token,
            code=code
        )

        encrypted_token = encrypt_google_token(
            flow.credentials.to_json()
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
        <body style="font-family:Arial;text-align:center;padding:50px">
            <h2>Google Drive Connected Successfully!</h2>
            <p>Your Google account is now connected to ExPYQ.</p>
            <a href="https://www.expyq.in/admin">Open Admin Panel</a>
        </body>
        </html>
        """)

    except jwt.ExpiredSignatureError:
        return HTMLResponse(
            '<h2>Connection expired. Please connect again.</h2>',
            status_code=400
        )

    except jwt.InvalidTokenError:
        return HTMLResponse(
            '<h2>Invalid OAuth state. Please connect again.</h2>',
            status_code=400
        )

    except Exception:
        logger.exception(
            'Google Drive OAuth callback failed'
        )

        return HTMLResponse(
            '<h2>Google Drive connection failed. Check Render Logs.</h2>',
            status_code=500
        )


# --------------------------------------------------
# LOGIN
# --------------------------------------------------

class LoginIn(BaseModel):
    email: str
    password: str


@api.post('/auth/login')
async def login(
    payload: LoginIn,
    request: Request
):
    email = payload.email.strip().lower()
    ident = email

    attempt = await db.login_attempts.find_one(
        {'identifier': ident}
    )

    if (
        attempt
        and attempt.get('count', 0) >= 5
        and attempt.get('locked_until', '') > now_iso()
    ):
        raise HTTPException(
            429,
            'Too many failed attempts. Try again in 15 minutes.'
        )

    user = await db.users.find_one(
        {'email': email}
    )

    if not user or not verify_password(
        payload.password,
        user.get('password_hash', '')
    ):
        count = (attempt or {}).get('count', 0) + 1

        if (
            attempt
            and attempt.get('locked_until', '')
            and attempt['locked_until'] <= now_iso()
        ):
            count = 1

        await db.login_attempts.update_one(
            {'identifier': ident},
            {
                '$set': {
                    'count': count,
                    'locked_until': (
                        datetime.now(timezone.utc)
                        + timedelta(minutes=15)
                    ).isoformat()
                }
            },
            upsert=True
        )

        raise HTTPException(
            401,
            'Invalid email or password'
        )

    await db.login_attempts.delete_many(
        {'identifier': ident}
    )

    return {
        'token': create_token(user['id'], email),
        'user': {
            'id': user['id'],
            'email': email,
            'name': user.get('name'),
            'role': user['role']
        }
    }


@api.get('/auth/me')
async def me(
    user: dict = Depends(require_admin)
):
    return user


# --------------------------------------------------
# MODELS
# --------------------------------------------------

class Category(BaseModel):
    model_config = ConfigDict(extra='ignore')

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4())
    )

    slug: str
    url_slug: str = ''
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

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4())
    )

    category_id: str
    url_slug: str = ''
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

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4())
    )

    exam_id: str
    url_slug: str = ''
    title: str
    year: int
    subject: str = 'General'
    language: str = 'English'
    about: str = ''
    file_path: str = ''
    drive_file_id: str = ''
    drive_url: str = ''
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


class Section(BaseModel):
    model_config = ConfigDict(extra='ignore')

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4())
    )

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
    links: List[PostLink] = Field(default_factory=list)


class Post(PostIn):
    model_config = ConfigDict(extra='ignore')

    id: str = Field(
        default_factory=lambda: str(uuid.uuid4())
    )

    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


class SiteSettings(BaseModel):
    whatsapp_url: str = ''
    telegram_url: str = ''


# --------------------------------------------------
# HELPERS
# --------------------------------------------------


def slugify_text(value: str) -> str:
    """Convert a name into a clean URL slug."""
    value = unicodedata.normalize(
        'NFKD',
        str(value or '')
    )

    value = value.encode(
        'ascii',
        'ignore'
    ).decode('ascii')

    value = value.lower().strip()

    value = re.sub(
        r'[^a-z0-9]+',
        '-',
        value
    )

    return value.strip('-') or 'item'


async def generate_unique_slug(
    collection,
    value: str,
    exclude_id: Optional[str] = None
) -> str:
    """Generate a unique slug without overwriting existing records."""

    base = slugify_text(value)
    candidate = base
    counter = 2

    while True:
        query = {'url_slug': candidate}

        if exclude_id:
            query['id'] = {'$ne': exclude_id}

        existing = await db[collection].find_one(
            query,
            {'_id': 1}
        )

        if not existing:
            return candidate

        candidate = f'{base}-{counter}'
        counter += 1


async def repair_duplicate_url_slugs(collection: str):
    """
    Repair duplicate non-empty SEO slugs before creating unique indexes.
    Keep the first record's URL and suffix later duplicates.
    """
    cursor = db[collection].find(
        {
            'url_slug': {
                '$exists': True,
                '$nin': [None, '']
            }
        },
        {
            '_id': 0,
            'id': 1,
            'url_slug': 1
        }
    ).sort('id', 1)

    seen = set()

    async for item in cursor:
        current_slug = item.get('url_slug')

        if not current_slug:
            continue

        if current_slug not in seen:
            seen.add(current_slug)
            continue

        replacement = await generate_unique_slug(
            collection,
            current_slug,
            exclude_id=item.get('id')
        )

        await db[collection].update_one(
            {
                'id': item.get('id'),
                'url_slug': current_slug
            },
            {
                '$set': {
                    'url_slug': replacement
                }
            }
        )

        seen.add(replacement)


async def migrate_existing_url_slugs():
    """
    Idempotently populate URL slugs for legacy records.
    Existing non-empty URL slugs are never changed.
    """

    # Categories: preserve the existing internal `slug` field.
    async for item in db.categories.find({}):
        if item.get('url_slug'):
            continue

        # Generate readable SEO slugs from category names.
        source = item.get('name') or item.get('id', '')
        if slugify_text(source) == 'item':
            source = f"item-{str(item.get('id', ''))[:8]}"

        url_slug = await generate_unique_slug(
            'categories', source, exclude_id=item.get('id')
        )
        await db.categories.update_one(
            {'id': item.get('id'), '$or': [
                {'url_slug': {'$exists': False}},
                {'url_slug': None},
                {'url_slug': ''}
            ]},
            {'$set': {'url_slug': url_slug}}
        )

    # Exams.
    async for item in db.exams.find({}):
        if item.get('url_slug'):
            continue

        source = item.get('name') or item.get('id', '')
        if slugify_text(source) == 'item':
            source = f"item-{str(item.get('id', ''))[:8]}"

        url_slug = await generate_unique_slug(
            'exams', source, exclude_id=item.get('id')
        )
        await db.exams.update_one(
            {'id': item.get('id'), '$or': [
                {'url_slug': {'$exists': False}},
                {'url_slug': None},
                {'url_slug': ''}
            ]},
            {'$set': {'url_slug': url_slug}}
        )

    # Papers: exam name + paper title + year.
    async for item in db.papers.find({}):
        if item.get('url_slug'):
            continue

        exam = await db.exams.find_one(
            {'id': item.get('exam_id')},
            {'_id': 0, 'name': 1}
        )
        source = ' '.join(filter(None, [
            (exam or {}).get('name', ''),
            item.get('title', ''),
            str(item.get('year', ''))
        ]))
        if slugify_text(source) == 'item':
            source = f"paper-{str(item.get('id', ''))[:8]}"

        url_slug = await generate_unique_slug(
            'papers', source, exclude_id=item.get('id')
        )
        await db.papers.update_one(
            {'id': item.get('id'), '$or': [
                {'url_slug': {'$exists': False}},
                {'url_slug': None},
                {'url_slug': ''}
            ]},
            {'$set': {'url_slug': url_slug}}
        )


async def get_category_by_url_slug(category_slug: str):
    category = await db.categories.find_one(
        {'url_slug': category_slug},
        {'_id': 0}
    )
    if not category:
        raise HTTPException(404, 'Category not found')
    return category


async def get_exam_by_url_slug(category_slug: str, exam_slug: str):
    category = await get_category_by_url_slug(category_slug)
    exam = await db.exams.find_one(
        {
            'category_id': category['id'],
            'url_slug': exam_slug
        },
        {'_id': 0}
    )
    if not exam:
        raise HTTPException(404, 'Exam not found')
    return category, exam


async def get_paper_by_url_slug(category_slug: str, paper_slug: str):
    category = await get_category_by_url_slug(category_slug)
    exam_ids = [
        item['id']
        async for item in db.exams.find(
            {'category_id': category['id']},
            {'_id': 0, 'id': 1}
        )
    ]
    paper = await db.papers.find_one(
        {
            'exam_id': {'$in': exam_ids},
            'url_slug': paper_slug
        },
        {'_id': 0}
    )
    if not paper:
        raise HTTPException(404, 'Paper not found')

    exam = await db.exams.find_one(
        {'id': paper['exam_id']},
        {'_id': 0}
    )
    if not exam:
        raise HTTPException(404, 'Exam not found')

    return category, exam, paper

def clean_links(links: List[PostLink]):
    output = []

    for link in links:
        label = link.label.strip()
        url = link.url.strip()

        if not label or not url:
            continue

        if not re.match(r'^https?://', url, re.I):
            raise HTTPException(
                400,
                f'Link for "{label}" must start with http:// or https://'
            )

        output.append({
            'label': label,
            'url': url
        })

    return output


def check_drive_url(url: str):
    url = url.strip()

    if not re.match(
        r'^https://(drive|docs)\.google\.com/',
        url,
        re.I
    ):
        raise HTTPException(
            400,
            'Please paste a valid Google Drive file link'
        )

    if not extract_drive_file_id(url):
        raise HTTPException(
            400,
            'Could not extract Google Drive file ID'
        )

    return url


def extract_drive_file_id(url: str):
    if not url:
        return ''

    match = (
        re.search(r'/d/([\w-]{10,})', url)
        or re.search(r'[?&]id=([\w-]{10,})', url)
    )

    return match.group(1) if match else ''


# --------------------------------------------------
# DEFAULT DATA
# --------------------------------------------------

async def ensure_categories():
    if await db.categories.count_documents({}) == 0:
        await db.categories.insert_many([
            Category(
                slug=slug,
                name=name,
                name_hi=name_hi,
                eligibility=eligibility
            ).model_dump()
            for slug, name, name_hi, eligibility
            in DEFAULT_CATEGORIES
        ])

    used_category_ids = await db.exams.distinct(
        'category_id'
    )

    await db.categories.delete_many({
        'slug': {
            '$in': ['latest-jobs', 'recent-exams']
        },
        'id': {
            '$nin': used_category_ids
        }
    })

    if await db.sections.count_documents({}) == 0:
        await db.sections.insert_many([
            Section(
                name=name,
                name_hi=name_hi,
                order=index
            ).model_dump()
            for index, (name, name_hi)
            in enumerate(DEFAULT_SECTIONS)
        ])


# --------------------------------------------------
# SITEMAP
# --------------------------------------------------

@api.get('/sitemap.xml')
async def sitemap(request: Request):
    """Publish only useful, reachable public pages in the canonical sitemap."""
    base = SITE_URL.rstrip('/')
    today = now_iso()[:10]

    def lastmod(record, fallback=today):
        value = (
            record.get('updated_at')
            or record.get('created_at')
            or fallback
        )
        return str(value)[:10]

    categories = await db.categories.find({}, {'_id': 0}).to_list(50000)
    exams = await db.exams.find({}, {'_id': 0}).to_list(50000)
    papers = await db.papers.find({}, {'_id': 0}).to_list(50000)

    categories_by_id = {item['id']: item for item in categories}
    exams_by_id = {item['id']: item for item in exams}

    published_papers = [
        paper for paper in papers
        if paper.get('url_slug')
        and (
            paper.get('drive_file_id')
            or paper.get('drive_url')
            or paper.get('official_url')
            or paper.get('file_path')
        )
        and paper.get('exam_id') in exams_by_id
    ]

    papers_by_exam = {}
    for paper in published_papers:
        papers_by_exam.setdefault(paper['exam_id'], []).append(paper)

    eligible_exam_ids = {
        exam_id for exam_id, items in papers_by_exam.items() if items
    }

    urls = [(f'{base}/', today)]
    eligible_category_ids = set()
    for exam_id in eligible_exam_ids:
        exam = exams_by_id[exam_id]
        category_id = exam.get('category_id')
        category = categories_by_id.get(category_id)
        if category and category.get('url_slug'):
            eligible_category_ids.add(category_id)

    for category_id in eligible_category_ids:
        category = categories_by_id[category_id]
        urls.append((f"{base}/{category['url_slug']}/", lastmod(category)))

    for exam_id in eligible_exam_ids:
        exam = exams_by_id[exam_id]
        category = categories_by_id.get(exam.get('category_id'))
        if not category or not category.get('url_slug') or not exam.get('url_slug'):
            continue
        urls.append((
            f"{base}/{category['url_slug']}/{exam['url_slug']}",
            lastmod(exam)
        ))

    for paper in published_papers:
        exam = exams_by_id.get(paper.get('exam_id'))
        category = categories_by_id.get((exam or {}).get('category_id'))
        if not exam or not category or not category.get('url_slug'):
            continue
        urls.append((
            f"{base}/{category['url_slug']}/{paper['url_slug']}",
            lastmod(paper, lastmod(exam))
        ))

    published_posts = await db.posts.find(
        {}, {'_id': 0, 'id': 1, 'section_id': 1, 'title': 1,
             'short_info': 1, 'details': 1, 'updated_at': 1,
             'created_at': 1}
    ).to_list(50000)

    eligible_posts = [
        post for post in published_posts
        if post.get('id')
        and str(post.get('title') or '').strip()
        and (
            str(post.get('short_info') or '').strip()
            or str(post.get('details') or '').strip()
        )
    ]

    for post in eligible_posts:
        urls.append((f"{base}/post/{post['id']}", lastmod(post)))

    eligible_section_ids = {
        post.get('section_id')
        for post in eligible_posts
        if post.get('section_id')
    }
    if eligible_section_ids:
        async for section in db.sections.find(
            {'id': {'$in': list(eligible_section_ids)}},
            {'_id': 0, 'id': 1, 'created_at': 1, 'updated_at': 1}
        ):
            urls.append((f"{base}/section/{section['id']}", lastmod(section)))

    unique_urls = {}
    for url, date in urls:
        if url not in unique_urls or date > unique_urls[url]:
            unique_urls[url] = date

    body = '\n'.join(
        '  <url>\n'
        f'    <loc>{html.escape(url)}</loc>\n'
        f'    <lastmod>{html.escape(date)}</lastmod>\n'
        '  </url>'
        for url, date in unique_urls.items()
    )
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f'{body}\n'
        '</urlset>'
    )
    return Response(
        content=xml,
        media_type='application/xml',
        headers={'Cache-Control': 'public, max-age=300'}
    )


# --------------------------------------------------
# HEALTH
# --------------------------------------------------

@api.get('/health')
async def health():
    await check_database_connection()
    return {'status': 'ok', 'database': 'ok'}


# --------------------------------------------------
# SEO URL LOOKUP ROUTES
# --------------------------------------------------

@api.get('/seo/categories/{category_slug}')
async def seo_category(category_slug: str):
    return await get_category_by_url_slug(category_slug)


@api.get('/seo/exams/{category_slug}/{exam_slug}')
async def seo_exam(category_slug: str, exam_slug: str):
    category, exam = await get_exam_by_url_slug(
        category_slug, exam_slug
    )
    return {'category': category, 'exam': exam}


@api.get('/seo/papers/{category_slug}/{paper_slug}')
async def seo_paper(category_slug: str, paper_slug: str):
    category, exam, paper = await get_paper_by_url_slug(
        category_slug, paper_slug
    )
    return {
        'category': category,
        'exam': exam,
        'paper': paper,
        'pdf_url': f"/api/papers/{paper['id']}/file"
    }


# --------------------------------------------------
# CATEGORIES
# --------------------------------------------------

@api.get('/categories', response_model=List[Category])
async def categories():
    docs = await db.categories.find(
        {},
        {'_id': 0}
    ).to_list(200)

    return sorted(
        docs,
        key=lambda category: (
            not category.get('pinned'),
            category.get('slug') != 'latest-jobs',
            category.get('name', '').lower()
        )
    )


@api.post('/categories', response_model=Category)
async def create_category(
    payload: CategoryIn,
    _=Depends(require_admin)
):
    obj = Category(
    slug=uuid.uuid4().hex[:8],
    url_slug=await generate_unique_slug(
        'categories',
        payload.name
    ),
    **payload.model_dump()
)

    await db.categories.insert_one(
        obj.model_dump()
    )

    return obj


@api.put('/categories/{item_id}', response_model=Category)
async def update_category(
    item_id: str,
    payload: CategoryIn,
    _=Depends(require_admin)
):
    doc = await db.categories.find_one_and_update(
        {'id': item_id},
        {'$set': payload.model_dump()},
        projection={'_id': 0},
        return_document=True
    )

    if not doc:
        raise HTTPException(404, 'Category not found')

    return doc


@api.delete('/categories/{item_id}')
async def delete_category(
    item_id: str,
    _=Depends(require_admin)
):
    exam_ids = [
        exam['id']
        async for exam in db.exams.find(
            {'category_id': item_id},
            {'id': 1}
        )
    ]

    await db.papers.delete_many({
        'exam_id': {'$in': exam_ids}
    })

    await db.exams.delete_many({
        'category_id': item_id
    })

    await db.categories.delete_one({
        'id': item_id
    })

    return {'ok': True}


# --------------------------------------------------
# EXAMS
# --------------------------------------------------

@api.get('/exams', response_model=List[Exam])
async def exams(category_id: Optional[str] = None):
    query = (
        {'category_id': category_id}
        if category_id else {}
    )

    return await db.exams.find(
        query,
        {'_id': 0}
    ).sort('name', 1).to_list(1000)


@api.get('/exams/{item_id}', response_model=Exam)
async def get_exam(item_id: str):
    doc = await db.exams.find_one(
        {'id': item_id},
        {'_id': 0}
    )

    if not doc:
        raise HTTPException(404, 'Exam not found')

    return doc


@api.post('/exams', response_model=Exam)
async def create_exam(
    payload: ExamIn,
    _=Depends(require_admin)
):
    obj = Exam(
    **payload.model_dump(),
    url_slug=await generate_unique_slug(
        'exams',
        payload.name
    )
)

    await db.exams.insert_one(
        obj.model_dump()
    )

    return obj


@api.put('/exams/{item_id}', response_model=Exam)
async def update_exam(
    item_id: str,
    payload: ExamIn,
    _=Depends(require_admin)
):
    doc = await db.exams.find_one_and_update(
        {'id': item_id},
        {'$set': payload.model_dump()},
        projection={'_id': 0},
        return_document=True
    )

    if not doc:
        raise HTTPException(404, 'Exam not found')

    return doc


@api.delete('/exams/{item_id}')
async def delete_exam(
    item_id: str,
    _=Depends(require_admin)
):
    await db.exams.delete_one({
        'id': item_id
    })

    await db.papers.delete_many({
        'exam_id': item_id
    })

    return {'ok': True}


# --------------------------------------------------
# PAPERS
# --------------------------------------------------

@api.get('/papers', response_model=List[Paper])
async def papers(
    q: Optional[str] = None,
    exam_id: Optional[str] = None,
    year: Optional[int] = None
):
    query = {}

    if exam_id:
        query['exam_id'] = exam_id

    if year:
        query['year'] = year

    if q:
        rx = {
            '$regex': re.escape(q),
            '$options': 'i'
        }

        query['$or'] = [
            {'title': rx},
            {'subject': rx},
            {'about': rx}
        ]

    return await db.papers.find(
        query,
        {'_id': 0}
    ).sort('year', -1).to_list(2000)


@api.post('/papers', response_model=Paper)
async def create_paper(
    exam_id: str = Form(...),
    title: str = Form(...),
    year: int = Form(...),
    subject: str = Form('General'),
    language: str = Form('English'),
    about: str = Form(''),
    drive_url: str = Form(''),
    file: Optional[UploadFile] = File(None),
    _=Depends(require_admin)
):
    if not await db.exams.find_one({
        'id': exam_id
    }):
        raise HTTPException(404, 'Exam not found')
        
    exam_doc = await db.exams.find_one(
    {'id': exam_id},
    {'_id': 0, 'name': 1}
)

    paper_slug_base = ' '.join(filter(None, [
    exam_doc.get('name', '') if exam_doc else '',
    title,
    str(year)
]))

    paper_url_slug = await generate_unique_slug(
    'papers',
    paper_slug_base
)
    base = {
        'exam_id': exam_id,
        'url_slug': paper_url_slug,
        'title': title,
        'year': year,
        'subject': subject or 'General',
        'language': language or 'English',
        'about': about
    }

    # Google Drive URL upload
    if drive_url.strip():
        valid_url = check_drive_url(drive_url)
        drive_id = extract_drive_file_id(valid_url)

        obj = Paper(
            **base,
            drive_file_id=drive_id,
            drive_url=valid_url,
            official_url=valid_url
        )

        await db.papers.insert_one(
            obj.model_dump()
        )

        return obj

    if not file:
        raise HTTPException(
            400,
            'Add a Google Drive link or choose a PDF file'
        )

    data = await file.read()

    if not data:
        raise HTTPException(400, 'Empty file')

    if not data.startswith(b'%PDF'):
        raise HTTPException(
            400,
            'Only PDF files are allowed'
        )

    try:
        credentials = await get_google_credentials()

        result = await asyncio.to_thread(
            upload_pdf_to_drive,
            credentials,
            data,
            file.filename or 'paper.pdf'
        )

    except HTTPException:
        raise

    except Exception:
        logger.exception('Google Drive upload failed')

        raise HTTPException(
            502,
            'Google Drive upload failed. Please try again.'
        )

    obj = Paper(
        **base,
        drive_file_id=result['id'],
        drive_url=result.get('webViewLink', ''),
        file_name=result.get(
            'name',
            file.filename or 'paper.pdf'
        ),
        file_size=int(
            result.get('size') or len(data)
        )
    )

    await db.papers.insert_one(
        obj.model_dump()
    )

    return obj


@api.put('/papers/{item_id}', response_model=Paper)
async def update_paper(
    item_id: str,
    payload: PaperUpdate,
    _=Depends(require_admin)
):
    changes = {
        key: value
        for key, value in payload.model_dump().items()
        if value is not None
    }

    if 'official_url' in changes:
        if changes['official_url'].strip():
            changes['official_url'] = check_drive_url(
                changes['official_url']
            )
        else:
            changes.pop('official_url')

    doc = await db.papers.find_one_and_update(
        {'id': item_id},
        {'$set': changes},
        projection={'_id': 0},
        return_document=True
    )

    if not doc:
        raise HTTPException(404, 'Paper not found')

    return doc


# --------------------------------------------------
# PDF VIEW AND DOWNLOAD
# --------------------------------------------------

@api.get('/papers/{item_id}/file')
async def paper_file(
    item_id: str,
    download: bool = False
):
    doc = await db.papers.find_one(
        {'id': item_id},
        {'_id': 0}
    )

    if not doc:
        raise HTTPException(404, 'Paper not found')

    try:
        # New and legacy Google Drive records
        drive_file_id = (
            doc.get('drive_file_id')
            or extract_drive_file_id(
                doc.get('drive_url', '')
            )
            or extract_drive_file_id(
                doc.get('official_url', '')
            )
        )

        if drive_file_id:
            credentials = await get_google_credentials()

            data = await asyncio.to_thread(
                download_drive_file,
                credentials,
                drive_file_id
            )

        elif doc.get('file_path'):
            data = await asyncio.to_thread(
                get_object,
                doc['file_path']
            )

        else:
            raise HTTPException(
                404,
                'PDF file is not available'
            )

        if not data or not data.startswith(b'%PDF'):
            raise HTTPException(
                502,
                'Invalid PDF received from storage'
            )

    except HTTPException:
        raise

    except Exception:
        logger.exception(
            'PDF download failed for paper %s',
            item_id
        )

        raise HTTPException(
            502,
            'Could not fetch PDF. Please try again.'
        )

    safe = re.sub(
        r'[^A-Za-z0-9._ -]+',
        '',
        f"{doc.get('title', 'paper')} {doc.get('year', '')}"
    ).strip().replace(' ', '_') or 'paper'

    disposition = (
        'attachment' if download else 'inline'
    )

    return Response(
        content=data,
        media_type='application/pdf',
        headers={
            'Content-Disposition': (
                f"{disposition}; filename=\"{safe}.pdf\"; "
                f"filename*=UTF-8''{quote(safe)}.pdf"
            ),
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, max-age=3600'
        }
    )


@api.delete('/papers/{item_id}')
async def delete_paper(
    item_id: str,
    _=Depends(require_admin)
):
    await db.papers.delete_one({
        'id': item_id
    })

    return {'ok': True}


# --------------------------------------------------
# SECTIONS
# --------------------------------------------------

@api.get('/sections', response_model=List[Section])
async def sections():
    return await db.sections.find(
        {},
        {'_id': 0}
    ).sort([
        ('order', 1),
        ('created_at', 1)
    ]).to_list(50)


@api.post('/sections', response_model=Section)
async def create_section(
    payload: SectionIn,
    _=Depends(require_admin)
):
    obj = Section(**payload.model_dump())

    await db.sections.insert_one(
        obj.model_dump()
    )

    return obj


@api.put('/sections/{item_id}', response_model=Section)
async def update_section(
    item_id: str,
    payload: SectionIn,
    _=Depends(require_admin)
):
    doc = await db.sections.find_one_and_update(
        {'id': item_id},
        {'$set': payload.model_dump()},
        projection={'_id': 0},
        return_document=True
    )

    if not doc:
        raise HTTPException(404, 'Section not found')

    return doc


@api.delete('/sections/{item_id}')
async def delete_section(
    item_id: str,
    _=Depends(require_admin)
):
    await db.posts.delete_many({
        'section_id': item_id
    })

    await db.sections.delete_one({
        'id': item_id
    })

    return {'ok': True}


# --------------------------------------------------
# POSTS
# --------------------------------------------------

POST_LIST_FIELDS = {
    '_id': 0,
    'id': 1,
    'section_id': 1,
    'title': 1,
    'title_hi': 1,
    'short_info': 1,
    'exam_id': 1,
    'highlight': 1,
    'created_at': 1,
    'updated_at': 1
}


@api.get('/posts')
async def posts(
    section_id: Optional[str] = None
):
    query = (
        {'section_id': section_id}
        if section_id else {}
    )

    return await db.posts.find(
        query,
        POST_LIST_FIELDS
    ).sort('created_at', -1).to_list(2000)


@api.get('/posts/{item_id}', response_model=Post)
async def get_post(item_id: str):
    doc = await db.posts.find_one(
        {'id': item_id},
        {'_id': 0}
    )

    if not doc:
        raise HTTPException(404, 'Post not found')

    return doc


async def validate_post(payload: PostIn):
    if not await db.sections.find_one({
        'id': payload.section_id
    }):
        raise HTTPException(404, 'Section not found')

    if payload.exam_id and not await db.exams.find_one({
        'id': payload.exam_id
    }):
        raise HTTPException(400, 'Linked exam not found')


@api.post('/posts', response_model=Post)
async def create_post(
    payload: PostIn,
    _=Depends(require_admin)
):
    await validate_post(payload)

    obj = Post(
        **{
            **payload.model_dump(),
            'links': clean_links(payload.links)
        }
    )

    await db.posts.insert_one(
        obj.model_dump()
    )

    return obj


@api.put('/posts/{item_id}', response_model=Post)
async def update_post(
    item_id: str,
    payload: PostIn,
    _=Depends(require_admin)
):
    await validate_post(payload)

    changes = {
        **payload.model_dump(),
        'links': clean_links(payload.links),
        'updated_at': now_iso()
    }

    doc = await db.posts.find_one_and_update(
        {'id': item_id},
        {'$set': changes},
        projection={'_id': 0},
        return_document=True
    )

    if not doc:
        raise HTTPException(404, 'Post not found')

    return doc


@api.delete('/posts/{item_id}')
async def delete_post(
    item_id: str,
    _=Depends(require_admin)
):
    await db.posts.delete_one({
        'id': item_id
    })

    return {'ok': True}


# --------------------------------------------------
# SETTINGS
# --------------------------------------------------

@api.get('/settings', response_model=SiteSettings)
async def get_settings():
    result = await db.settings.find_one(
        {'key': 'site'},
        {'_id': 0}
    )

    return result or {}


@api.put('/settings', response_model=SiteSettings)
async def update_settings(
    payload: SiteSettings,
    _=Depends(require_admin)
):
    values = payload.model_dump()

    for name, url in values.items():
        if url and not re.match(
            r'^https?://',
            url.strip(),
            re.I
        ):
            raise HTTPException(
                400,
                f'{name.split("_")[0].title()} link must start with https://'
            )

    await db.settings.update_one(
        {'key': 'site'},
        {
            '$set': {
                key: value.strip()
                for key, value in values.items()
            }
        },
        upsert=True
    )

    return payload


# --------------------------------------------------
# BOOTSTRAP
# --------------------------------------------------

@api.get('/bootstrap')
async def bootstrap():
    cats, exs, paps, secs, psts, sett = await asyncio.gather(
        categories(),
        exams(None),
        papers(None, None, None),
        sections(),
        posts(None),
        get_settings()
    )

    return {
        'categories': cats,
        'exams': exs,
        'papers': paps,
        'sections': secs,
        'posts': psts,
        'settings': SiteSettings(**sett).model_dump()
    }


# --------------------------------------------------
# REGISTER ROUTES
# --------------------------------------------------

app.include_router(api)


# --------------------------------------------------
# STARTUP
# --------------------------------------------------

@app.on_event('startup')
async def startup():
    await db.users.create_index(
        'email',
        unique=True
    )

    await db.login_attempts.create_index(
        'identifier'
    )

    for collection, field in [
        ('papers', 'exam_id'),
        ('papers', 'created_at'),
        ('exams', 'category_id'),
        ('posts', 'section_id'),
        ('posts', 'created_at'),
        ('categories', 'id'),
        ('exams', 'id'),
        ('papers', 'id'),
        ('posts', 'id')
    ]:
        await db[collection].create_index(field)

    # Paper indexes
    await db.papers.create_index([
        ('year', -1)
    ])

    await db.papers.create_index([
        ('exam_id', 1),
        ('year', -1)
    ])

    await db.google_drive_auth.create_index(
        'key',
        unique=True
    )

    await db.google_drive_states.create_index(
        'nonce',
        unique=True
    )

    await ensure_categories()

    # Repair duplicate slugs before creating unique indexes.
    for collection in ('categories', 'exams', 'papers'):
        await repair_duplicate_url_slugs(collection)

    await migrate_existing_url_slugs()

    # Slugs are unique within each resource collection.
    await db.categories.create_index('url_slug', unique=True, sparse=True)
    await db.exams.create_index('url_slug', unique=True, sparse=True)
    await db.papers.create_index('url_slug', unique=True, sparse=True)

    email = os.environ['ADMIN_EMAIL'].lower()

    if not await db.users.find_one({
        'email': email
    }):
        await db.users.insert_one({
            'id': str(uuid.uuid4()),
            'email': email,
            'password_hash': hash_password(
                os.environ['ADMIN_PASSWORD']
            ),
            'name': 'Admin',
            'role': 'admin',
            'created_at': now_iso()
        })


# --------------------------------------------------
# SHUTDOWN
# --------------------------------------------------

@app.on_event('shutdown')
async def shutdown():
    client.close()
