from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional
from pathlib import Path
from datetime import datetime, timezone
import os, uuid, logging

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')
client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]
app = FastAPI()
api = APIRouter(prefix='/api')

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

class Category(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    slug: str
    name: str
    name_hi: str = ''
    eligibility: str = ''
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class CategoryCreate(BaseModel):
    name: str
    name_hi: str = ''
    eligibility: str = ''

class Exam(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    category_id: str
    name: str
    name_hi: str = ''
    description: str = ''
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class ExamCreate(BaseModel):
    category_id: str
    name: str
    name_hi: str = ''
    description: str = ''

class Paper(BaseModel):
    model_config = ConfigDict(extra='ignore')
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    exam_id: str
    title: str
    year: int
    subject: str = 'General'
    language: str = 'English'
    official_url: str
    note: str = ''
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class PaperCreate(BaseModel):
    exam_id: str
    title: str
    year: int
    subject: str = 'General'
    language: str = 'English'
    official_url: str
    note: str = ''

async def ensure_categories():
    if await db.categories.count_documents({}) == 0:
        await db.categories.insert_many([Category(slug=s, name=n, name_hi=h, eligibility=e).model_dump() for s,n,h,e in DEFAULT_CATEGORIES])

@api.get('/health')
async def health(): return {'status': 'ok'}

@api.get('/categories', response_model=List[Category])
async def categories():
    await ensure_categories()
    return await db.categories.find({}, {'_id': 0}).sort('name', 1).to_list(100)

@api.post('/categories', response_model=Category)
async def create_category(payload: CategoryCreate):
    obj = Category(slug=uuid.uuid4().hex[:8], **payload.model_dump())
    await db.categories.insert_one(obj.model_dump())
    return obj

@api.get('/exams', response_model=List[Exam])
async def exams(category_id: Optional[str] = None):
    query = {'category_id': category_id} if category_id else {}
    return await db.exams.find(query, {'_id': 0}).sort('name', 1).to_list(500)

@api.post('/exams', response_model=Exam)
async def create_exam(payload: ExamCreate):
    obj = Exam(**payload.model_dump())
    await db.exams.insert_one(obj.model_dump())
    return obj

@api.get('/papers', response_model=List[Paper])
async def papers(q: Optional[str] = None, exam_id: Optional[str] = None, year: Optional[int] = None, subject: Optional[str] = None, language: Optional[str] = None):
    query = {}
    if exam_id: query['exam_id'] = exam_id
    if year: query['year'] = year
    if subject and subject != 'All subjects': query['subject'] = subject
    if language and language != 'All languages': query['language'] = language
    if q: query['$or'] = [{'title': {'$regex': q, '$options': 'i'}}, {'subject': {'$regex': q, '$options': 'i'}}]
    return await db.papers.find(query, {'_id': 0}).sort('year', -1).to_list(1000)

@api.post('/papers', response_model=Paper)
async def create_paper(payload: PaperCreate):
    obj = Paper(**payload.model_dump())
    await db.papers.insert_one(obj.model_dump())
    return obj

@api.delete('/categories/{item_id}')
async def delete_category(item_id: str):
    await db.categories.delete_one({'id': item_id})
    return {'ok': True}

@api.delete('/exams/{item_id}')
async def delete_exam(item_id: str):
    await db.exams.delete_one({'id': item_id})
    await db.papers.delete_many({'exam_id': item_id})
    return {'ok': True}

@api.delete('/papers/{item_id}')
async def delete_paper(item_id: str):
    await db.papers.delete_one({'id': item_id})
    return {'ok': True}

app.include_router(api)
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','), allow_methods=['*'], allow_headers=['*'])
logging.basicConfig(level=logging.INFO)
@app.on_event('shutdown')
async def shutdown(): client.close()