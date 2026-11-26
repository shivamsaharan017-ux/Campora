#!/usr/bin/env python3
"""Campora's dependency-free local web server and JSON API."""

from __future__ import annotations

import hashlib
import hmac
import http.cookies
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import ssl
import sys
import textwrap
import traceback
import uuid
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from email import policy
from email.parser import BytesParser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from time import monotonic
from urllib.parse import parse_qs, quote, unquote, urlencode, urlparse


ROOT = Path(__file__).resolve().parent
DATA_DIR = ROOT / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "campora.sqlite3"
HOST = os.environ.get("CAMPORA_HOST", "127.0.0.1")
PORT = int(os.environ.get("CAMPORA_PORT", "8000"))
FRONTEND_ORIGINS = {
    origin.strip().rstrip("/")
    for origin in os.environ.get("CAMPORA_FRONTEND_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(",")
    if origin.strip()
}
COOKIE_NAME = "campora_session"
SESSION_DAYS = 30
MAX_REQUEST_BYTES = 12 * 1024 * 1024
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_EXTENSIONS = {".pdf", ".doc", ".docx", ".ppt", ".pptx", ".txt", ".jpg", ".jpeg", ".png"}
ALLOWED_ROLES = {"Student", "Faculty or staff", "Campus partner", "Alumni"}
AUTH_FAILURES: dict[str, list[float]] = {}
AUTH_FAILURES_LOCK = Lock()


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def now_iso() -> str:
    return now_utc().replace(microsecond=0).isoformat().replace("+00:00", "Z")


def relative_time(value: str | None) -> str:
    if not value:
        return "Just now"
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
        delta = now_utc() - parsed
    except (ValueError, TypeError):
        return "Recently"
    minutes = max(0, int(delta.total_seconds() // 60))
    if minutes < 1:
        return "Just now"
    if minutes < 60:
        return f"{minutes} min ago"
    hours = minutes // 60
    if hours < 24:
        return f"{hours} hr ago"
    days = hours // 24
    if days == 1:
        return "Yesterday"
    if days < 7:
        return f"{days} days ago"
    return parsed.strftime("%b %d")


@contextmanager
def database():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH, timeout=15)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2**14, r=8, p=1, dklen=64, maxmem=64 * 1024 * 1024)
    return f"scrypt$16384$8$1${salt.hex()}${digest.hex()}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        scheme, n, r, p, salt_hex, digest_hex = encoded.split("$")
        if scheme != "scrypt":
            return False
        expected = bytes.fromhex(digest_hex)
        actual = hashlib.scrypt(password.encode("utf-8"), salt=bytes.fromhex(salt_hex), n=int(n), r=int(r), p=int(p), dklen=len(expected), maxmem=64 * 1024 * 1024)
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  role TEXT NOT NULL DEFAULT 'Student',
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  original_filename TEXT NOT NULL,
  stored_path TEXT NOT NULL,
  content_type TEXT NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS updates (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  author TEXT NOT NULL,
  display_time TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'megaphone',
  tone TEXT NOT NULL DEFAULT 'green',
  label TEXT NOT NULL DEFAULT 'Read update',
  resource_url TEXT NOT NULL DEFAULT '',
  file_id TEXT REFERENCES files(id),
  poster_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS updates_created_idx ON updates(created_at DESC);
CREATE TABLE IF NOT EXISTS sharing_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  owner TEXT NOT NULL,
  body TEXT NOT NULL,
  location TEXT NOT NULL,
  display_time TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  icon TEXT NOT NULL DEFAULT 'bookOpen',
  tone TEXT NOT NULL DEFAULT 'green',
  quantity TEXT NOT NULL DEFAULT 'Shared with campus',
  resource_url TEXT NOT NULL DEFAULT '',
  file_id TEXT REFERENCES files(id),
  poster_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sharing_created_idx ON sharing_items(created_at DESC);
CREATE TABLE IF NOT EXISTS food_listings (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  organization TEXT NOT NULL,
  body TEXT NOT NULL,
  quantity TEXT NOT NULL,
  pickup_time TEXT NOT NULL,
  location TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🥬',
  tag TEXT NOT NULL DEFAULT 'Today',
  resource_url TEXT NOT NULL DEFAULT '',
  file_id TEXT REFERENCES files(id),
  poster_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS food_created_idx ON food_listings(created_at DESC);
CREATE TABLE IF NOT EXISTS food_claims (
  listing_id TEXT NOT NULL REFERENCES food_listings(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (listing_id, user_id)
);
CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  organization TEXT NOT NULL,
  body TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  deadline TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'sparkles',
  tone TEXT NOT NULL DEFAULT 'green',
  action TEXT NOT NULL DEFAULT 'View opportunity',
  resource_url TEXT NOT NULL DEFAULT '',
  file_id TEXT REFERENCES files(id),
  poster_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS opportunities_created_idx ON opportunities(created_at DESC);
CREATE TABLE IF NOT EXISTS saved_opportunities (
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (opportunity_id, user_id)
);
CREATE TABLE IF NOT EXISTS share_requests (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES sharing_items(id) ON DELETE CASCADE,
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE(item_id, requester_id)
);
CREATE TABLE IF NOT EXISTS opportunity_applications (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
  applicant_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE(opportunity_id, applicant_id)
);
CREATE TABLE IF NOT EXISTS climate_locations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  distance TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'mapPin',
  is_open INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS climate_checkins (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS resource_metrics (
  metric TEXT PRIMARY KEY,
  value REAL NOT NULL,
  unit TEXT NOT NULL,
  display_value TEXT NOT NULL,
  source TEXT NOT NULL,
  is_sample INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS resource_readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  metric TEXT NOT NULL,
  label TEXT NOT NULL,
  value REAL NOT NULL,
  unit TEXT NOT NULL,
  source TEXT NOT NULL,
  recorded_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS readings_metric_idx ON resource_readings(metric, recorded_at);
"""


def starter_guide(key: str, department: str, subject: str, unit: str, body: str, icon: str = "bookOpen", tone: str = "green", reference: str = "") -> tuple:
    tags = [f"Department: {department}", f"Subject: {subject}", f"Unit: {unit}", "AI-generated"]
    return (f"starter-{key}", f"{subject} · {unit.split(' · ', 1)[-1]}", department, body, tags, f"{unit.split(' · ', 1)[0]} · 5 min read", reference, icon, tone)


_CSE = "https://www.aicte.gov.in/sites/default/files/Updated-AICTE%20-%20UG%20CSE.pdf"
_ECE = "https://www.aicte.gov.in/sites/default/files/Final_ECE.pdf"
_MECH = "https://aicte-qa.aicte-india.org/sites/default/files/Final_Mechanical%20Engg.pdf"
_CIVIL = "https://aicte-qa.aicte-india.org/sites/default/files/AICTE%20Model%20Curriculum%20_UG_Civil_2024.pdf"

# Original, concise AI-written study guides. They are shared starter material,
# grouped by department/subject/unit; each institution's syllabus order can vary.
STARTER_GUIDES = [
    starter_guide("cs-dsa-u1", "Computer Science & IT", "Data Structures & Algorithms", "Unit 1 · Arrays and complexity", "An array stores values at consecutive indexes. Indexed access is O(1); inserting in the middle may shift later items and take O(n). Big-O describes growth as input size increases, so ignore constants when comparing large inputs. Practice: find a maximum in one pass and count the comparisons.", "bookOpen", "blue", _CSE),
    starter_guide("cs-dsa-u2", "Computer Science & IT", "Data Structures & Algorithms", "Unit 2 · Linked lists and stacks", "A linked list stores each value with a link to the next node; traversal is sequential, while insertion is efficient once the position is known. A stack follows LIFO: push and pop operate at the top. Trace pointer changes before coding, and test empty, one-item, and repeated-item cases. Practice: reverse a three-node list on paper.", "bookOpen", "blue", _CSE),
    starter_guide("cs-programming-u1", "Computer Science & IT", "Programming Fundamentals", "Unit 1 · Algorithms and flowcharts", "Describe an algorithm with a finite sequence of unambiguous steps. A flowchart makes decisions and loops visible; pseudocode keeps the logic independent of a programming language. Trace a small input by hand, then test a boundary such as zero or equal values. Practice: write steps to find the largest of three numbers.", "code", "green", _CSE),
    starter_guide("cs-programming-u2", "Computer Science & IT", "Programming Fundamentals", "Unit 2 · Decisions, loops, and functions", "A selection statement chooses a path from a Boolean condition; a loop repeats work while its stopping rule remains clear. Functions name a task, accept inputs, and may return a result. Keep loop progress explicit to avoid infinite loops. Practice: write a function that sums integers from 1 through n and state what it returns when n is zero.", "code", "green", _CSE),
    starter_guide("math-linear-u1", "Mathematics", "Linear Algebra", "Unit 1 · Matrices and linear systems", "For Ax=b, elementary row operations preserve the solution set and reduce the system to echelon form. Pivot columns identify leading variables; free variables may yield infinitely many solutions when the system is consistent. Check matrix dimensions before multiplication. Practice: solve a 2×2 system by row reduction and verify by substitution.", "chart", "green", _CSE),
    starter_guide("math-linear-u2", "Mathematics", "Linear Algebra", "Unit 2 · Determinants and eigenvalues", "The determinant indicates whether a square matrix is invertible: a nonzero determinant means the columns are linearly independent. An eigenvector v satisfies Av=λv; λ is its eigenvalue. For a 2×2 matrix, solve det(A−λI)=0, then find a nonzero vector in the null space of A−λI. Practice: check an eigenpair by multiplication.", "chart", "green"),
    starter_guide("ece-devices-u1", "Electronics & Communication", "Electronic Devices", "Unit 1 · Semiconductor and p-n junction", "Donor doping produces n-type material with electrons as majority carriers; acceptor doping produces p-type material with holes as majority carriers. A p-n junction forms a depletion region and built-in potential. For a diode circuit, mark anode and cathode, state the assumed bias, then verify current direction.", "bolt", "blue", _ECE),
    starter_guide("ece-devices-u2", "Electronics & Communication", "Electronic Devices", "Unit 2 · Diode circuits and rectifiers", "A forward-biased diode conducts after its practical threshold; a reverse-biased diode ideally blocks current. A rectifier uses diode directionality to convert alternating input into pulsating direct output. A full-wave circuit uses both half-cycles, and a filter capacitor reduces ripple. Practice: sketch input and output waveforms and label polarity.", "bolt", "blue", _ECE),
    starter_guide("mech-mechanics-u1", "Mechanical Engineering", "Engineering Mechanics", "Unit 1 · Force systems and equilibrium", "A free-body diagram isolates an object and shows every external force, support reaction, and applied couple. For a planar rigid body in static equilibrium, use ΣFx=0, ΣFy=0, and ΣM=0. Choose a sign convention, solve reactions, then check net force and moment. Practice: draw a simply supported beam with one point load.", "settings", "amber", _MECH),
    starter_guide("mech-mechanics-u2", "Mechanical Engineering", "Engineering Mechanics", "Unit 2 · Friction and work", "For dry friction, the limiting value is F=μN, where N is the normal reaction and μ depends on the surfaces. Friction opposes impending or actual relative motion. Work by a constant force is W=F·s·cosθ; a negative value means energy leaves the chosen system. Practice: identify the impending-motion direction before writing a friction equation.", "settings", "amber", _MECH),
    starter_guide("civil-survey-u1", "Civil Engineering", "Surveying & Geomatics", "Unit 1 · Field notes and measurement error", "Surveying establishes relative positions using measured distances, directions, and elevations. Accuracy is closeness to a reference value; precision is repeatability. Record instrument setup, units, conditions, and readings so another team can audit the field book. Practice: list checks before accepting a closed-traverse record.", "map", "green", _CIVIL),
    starter_guide("civil-survey-u2", "Civil Engineering", "Surveying & Geomatics", "Unit 2 · Levelling and contours", "Levelling determines height differences from backsight and foresight readings. With a known benchmark, height of instrument = benchmark RL + backsight; a new RL = height of instrument − foresight. A contour joins equal elevations; close spacing signals a steeper slope. Practice: compute two reduced levels and check the arithmetic closure.", "map", "green", _CIVIL),
    starter_guide("electrical-circuits-u1", "Electrical Engineering", "Circuit Analysis", "Unit 1 · Ohm’s and Kirchhoff’s laws", "Ohm’s law is V=IR for an ohmic element. Kirchhoff’s Current Law says signed currents at a node sum to zero; Kirchhoff’s Voltage Law says signed voltage changes around a closed loop sum to zero. Choose current directions first; a negative result means the real direction is opposite. Practice: reduce a series-parallel network before solving.", "bolt", "amber"),
    starter_guide("electrical-circuits-u2", "Electrical Engineering", "Circuit Analysis", "Unit 2 · Nodal and mesh methods", "Nodal analysis applies KCL at unknown-voltage nodes; express each branch current with Ohm’s law and solve the simultaneous equations. Mesh analysis applies KVL around independent loops. Keep the reference node and current directions consistent. Practice: solve a two-node resistive network, then verify total power supplied equals power absorbed.", "bolt", "amber"),
    starter_guide("environment-ecology-u1", "Environmental Studies", "Ecology & Sustainability", "Unit 1 · Ecosystems and energy flow", "An ecosystem links organisms with their physical environment. Producers capture energy; consumers transfer only part of it through food webs, while decomposers return nutrients. Energy flows one way and is lost as heat at each transfer, while matter cycles. Practice: draw a local food web and mark a human pressure on it.", "leaf", "green"),
    starter_guide("environment-ecology-u2", "Environmental Studies", "Ecology & Sustainability", "Unit 2 · Biodiversity and conservation", "Biodiversity includes variation within species, between species, and across ecosystems. Habitat loss, invasive species, pollution, overuse, and climate change can reduce it. In-situ conservation protects organisms in their habitats; ex-situ approaches include seed banks and captive breeding. Practice: compare two conservation choices for a nearby habitat.", "leaf", "green"),
    starter_guide("business-operations-u1", "Business & Management", "Operations Management", "Unit 1 · Inputs, outputs, and process flow", "Operations transform people, materials, information, and energy into products or services. Map each process step before trying to optimize it. The bottleneck has the lowest effective capacity and constrains overall throughput; adding work elsewhere may only increase waiting. Practice: map a meal pickup and identify its queue bottleneck.", "chart", "blue"),
    starter_guide("business-operations-u2", "Business & Management", "Operations Management", "Unit 2 · Quality and continuous improvement", "Quality means meeting agreed requirements consistently. A process map helps locate rework; a check sheet records how often problems occur. The Plan–Do–Study–Act cycle tests one improvement, measures its result, and adjusts before wider rollout. Practice: define one measurable quality indicator for a campus service.", "chart", "blue"),
    starter_guide("physics-mechanics-u1", "Physics", "Introductory Physics", "Unit 1 · Motion and Newton’s laws", "Velocity is the rate of change of position; acceleration is the rate of change of velocity. Newton’s second law gives ΣF=ma for constant mass. Draw a free-body diagram before choosing axes, then separate perpendicular components. Practice: predict how doubling the net force changes acceleration for the same mass.", "bolt", "amber"),
    starter_guide("physics-mechanics-u2", "Physics", "Introductory Physics", "Unit 2 · Work, energy, and power", "Work transfers energy when force acts through displacement: W=F·s·cosθ for a constant force. Kinetic energy is ½mv²; near Earth, gravitational potential energy is mgh. Power is the rate of energy transfer, measured in watts. Practice: compare the work of equal forces parallel and perpendicular to motion.", "bolt", "amber"),
    starter_guide("chemistry-water-u1", "Chemistry", "General Chemistry", "Unit 1 · Atoms, bonding, and properties", "Atoms contain a nucleus and electrons arranged in quantized states. Ionic bonding follows electron transfer and electrostatic attraction; covalent bonding shares electron pairs. Molecular shape affects polarity because bond dipoles add as vectors. Practice: sketch a molecule, mark bond dipoles, and decide whether they cancel.", "drop", "blue"),
    starter_guide("chemistry-water-u2", "Chemistry", "General Chemistry", "Unit 2 · Solutions, pH, and water quality", "Concentration states how much solute is present in a defined amount of solution. pH is logarithmic, so a one-unit change represents a tenfold change in hydrogen-ion activity. Hardness mainly comes from dissolved calcium and magnesium. When comparing water samples, report the measurement method and units. Practice: interpret pH and hardness together.", "drop", "blue"),
    starter_guide("life-cell-u1", "Life Sciences", "Cell Biology", "Unit 1 · Cell structure and membranes", "The cell membrane is a selectively permeable phospholipid bilayer with embedded proteins. Diffusion moves particles down a concentration gradient; osmosis is water movement across a selectively permeable membrane. Organelles divide work, such as energy conversion in mitochondria and protein synthesis at ribosomes. Practice: predict water movement for a cell in a concentrated solution.", "leaf", "green"),
    starter_guide("life-cell-u2", "Life Sciences", "Cell Biology", "Unit 2 · Cell cycle and inheritance", "The cell cycle includes growth, DNA replication, and division. Mitosis produces two daughter cells with the same chromosome number; meiosis produces cells with half the number and creates variation. Keep chromosome number distinct from DNA molecule count when tracing stages. Practice: explain why meiosis is needed before fertilization.", "leaf", "green"),
    starter_guide("humanities-writing-u1", "Humanities & Communication", "Academic Writing", "Unit 1 · Claims, evidence, and structure", "A clear academic paragraph makes one focused claim, supports it with relevant evidence, and explains how that evidence supports the claim. A thesis sets the paper’s direction; each section should advance it. Distinguish a source’s finding from your interpretation and cite borrowed ideas. Practice: turn a broad topic into a debatable one-sentence thesis.", "bookOpen", "blue"),
    starter_guide("humanities-writing-u2", "Humanities & Communication", "Academic Writing", "Unit 2 · Research and source evaluation", "Check who created a source, what evidence it uses, when it was published, and what purpose it serves. Primary sources provide direct records; secondary sources interpret them. Compare claims across independent sources and record citation details while researching. Practice: evaluate two sources that disagree and identify what evidence would resolve the difference.", "bookOpen", "blue"),
    starter_guide("math-calculus-u1", "Mathematics", "Calculus", "Unit 1 · Limits and continuity", "A limit describes the value a function approaches, even when the function is not defined there. For a continuous function, the limit equals its value. Factor or rationalize before substituting into an indeterminate 0/0 form, and check one-sided limits at piecewise boundaries. Practice: find a removable discontinuity and state the value that would make the function continuous.", "chart", "green"),
    starter_guide("math-calculus-u2", "Mathematics", "Calculus", "Unit 2 · Derivatives and applications", "The derivative is the instantaneous rate of change and the slope of the tangent. Use the product, quotient, and chain rules with parentheses intact. A critical point occurs where f′ is zero or undefined; it is a candidate, not automatically a maximum or minimum. Practice: differentiate a composite function and interpret the sign of its derivative.", "chart", "green"),
    starter_guide("ece-signals-u1", "Electronics & Communication", "Signals & Systems", "Unit 1 · Signal properties and operations", "A signal maps an independent variable such as time to a value. Classify it as continuous or discrete, periodic or aperiodic, and even or odd. Time shifting x(t−t₀) delays a signal; scaling x(at) compresses it when |a|>1. Practice: sketch a shifted unit step and identify its transition time.", "bolt", "blue", _ECE),
    starter_guide("ece-signals-u2", "Electronics & Communication", "Signals & Systems", "Unit 2 · LTI systems and convolution", "A linear time-invariant system is determined by its impulse response h. For input x and output y, convolution combines shifted, weighted copies: y=x*h. Check support intervals first, then integrate or sum only where the signals overlap. Practice: convolve two unit-width rectangular pulses and sketch the triangular output.", "bolt", "blue", _ECE),
    starter_guide("mech-thermo-u1", "Mechanical Engineering", "Thermodynamics", "Unit 1 · Systems, state, and properties", "Choose a system boundary before applying energy balances. A closed system exchanges energy but not mass; a control volume can exchange both. State properties include pressure, temperature, and specific volume. Absolute temperature is required in gas relations. Practice: classify a sealed piston and a steady-flow nozzle as closed system or control volume.", "settings", "amber", _MECH),
    starter_guide("mech-thermo-u2", "Mechanical Engineering", "Thermodynamics", "Unit 2 · First law and energy balance", "The first law accounts for energy conservation. For a closed system, change in total energy equals heat added minus work done by the system. For a steady control volume, include enthalpy carried by mass and any shaft work. State sign conventions before substituting values. Practice: write the simplified balance for an insulated turbine.", "settings", "amber", _MECH),
    starter_guide("civil-materials-u1", "Civil Engineering", "Construction Materials", "Unit 1 · Cement, aggregates, and concrete", "Concrete combines cement paste and aggregate; water enables hydration, while excess water can raise porosity and reduce strength. Aggregate grading affects packing and workability. A mix proportion is meaningful only with units and a specified basis. Practice: explain why adding water at site can change both slump and hardened strength.", "map", "green", _CIVIL),
    starter_guide("civil-materials-u2", "Civil Engineering", "Construction Materials", "Unit 2 · Testing and durability", "A material test is useful only when sampling, specimen dimensions, curing, and loading method are controlled. Compressive strength is force divided by loaded area. Durability also depends on exposure: moisture, salts, and temperature cycles can accelerate deterioration. Practice: list the measurements needed to compare two concrete strength results fairly.", "map", "green", _CIVIL),
    starter_guide("electrical-machines-u1", "Electrical Engineering", "Electrical Machines", "Unit 1 · Magnetic circuits and transformers", "A changing magnetic flux induces emf according to Faraday’s law; the induced direction opposes the change. A transformer transfers AC power through mutual induction, with ideal voltage ratio matching turns ratio. Core losses and winding resistance make real efficiency less than 100%. Practice: estimate secondary voltage from a turns ratio and identify one source of loss.", "bolt", "amber"),
    starter_guide("electrical-machines-u2", "Electrical Engineering", "Electrical Machines", "Unit 2 · DC machines and torque", "A DC motor’s armature conductors experience force in a magnetic field; their combined effect produces torque. Back emf rises with speed and limits armature current. A generator reverses the energy direction while using electromagnetic induction. Practice: predict what happens to starting current if a motor is connected directly before it speeds up.", "bolt", "amber"),
    starter_guide("environment-climate-u1", "Environmental Studies", "Climate Science", "Unit 1 · Climate system and greenhouse effect", "Climate describes long-term patterns, while weather is short-term atmospheric conditions. Greenhouse gases absorb and re-emit outgoing infrared energy; the natural greenhouse effect keeps Earth warmer than it would otherwise be. Human emissions strengthen this effect. Practice: distinguish a single cold day from evidence about a long-term climate trend.", "leaf", "green"),
    starter_guide("environment-climate-u2", "Environmental Studies", "Climate Science", "Unit 2 · Mitigation, adaptation, and resilience", "Mitigation reduces sources of greenhouse gases or increases removals; adaptation reduces harm from climate impacts. Resilience includes preparing, responding, and recovering while protecting vulnerable groups. Compare options by emissions, cost, time, and who benefits. Practice: classify a campus shade corridor and a rooftop solar array as adaptation, mitigation, or both.", "leaf", "green"),
    starter_guide("business-accounting-u1", "Business & Management", "Financial Accounting", "Unit 1 · Accounting equation and transactions", "The accounting equation is Assets = Liabilities + Equity. Every transaction has at least two effects that keep it balanced: a cash purchase reduces cash and increases equipment, for example. Record transactions only when supported by evidence. Practice: show the equation effects of receiving a short-term loan and buying supplies with cash.", "chart", "blue"),
    starter_guide("business-accounting-u2", "Business & Management", "Financial Accounting", "Unit 2 · Income, expenses, and statements", "Revenue earned minus expenses incurred gives profit for a period; cash received can occur at a different time. An income statement summarizes performance, while a balance sheet shows position at a date. Keep period and currency clear. Practice: explain why a credit sale can increase revenue before cash is collected.", "chart", "blue"),
    starter_guide("physics-waves-u1", "Physics", "Waves & Optics", "Unit 1 · Wave motion and superposition", "A periodic wave has wavelength λ, frequency f, and speed v=fλ. Superposition adds displacements when waves overlap; phase determines whether they reinforce or cancel. Frequency stays fixed by the source when a wave changes medium, while speed and wavelength can change. Practice: calculate wavelength from a measured speed and frequency.", "bolt", "amber"),
    starter_guide("physics-waves-u2", "Physics", "Waves & Optics", "Unit 2 · Reflection, refraction, and lenses", "Refraction occurs when wave speed changes across a boundary; Snell’s law relates incident and refracted angles to refractive indices. A converging lens forms a real image when the object is beyond its focal length. Use a sign convention consistently in the lens equation. Practice: draw principal rays for an object beyond 2f.", "bolt", "amber"),
    starter_guide("chem-organic-u1", "Chemistry", "Organic Chemistry", "Unit 1 · Functional groups and structure", "A functional group is a recurring atom arrangement that influences a molecule’s reactions. Identify the longest parent chain, number it consistently, then name substituents and the principal group. Structural isomers share a molecular formula but differ in connectivity. Practice: draw two constitutional isomers for a small alkane formula and compare their names.", "drop", "blue"),
    starter_guide("chem-organic-u2", "Chemistry", "Organic Chemistry", "Unit 2 · Reaction patterns and mechanisms", "A reaction mechanism tracks electron movement, not just the overall equation. Curved arrows begin at an electron pair or bond and point to where electrons move. Nucleophiles donate electron density; electrophiles accept it. Check charge and atom balance at every step. Practice: mark the nucleophile and electrophile in a simple substitution reaction.", "drop", "blue"),
    starter_guide("life-genetics-u1", "Life Sciences", "Genetics", "Unit 1 · Mendelian inheritance", "A gene can have alternative alleles, and genotype describes an allele combination while phenotype describes an observable trait. A Punnett square lists possible gametes and offspring combinations under stated assumptions. Probability predicts expected proportions, not exact family outcomes. Practice: cross two heterozygous parents and state genotype and phenotype ratios for complete dominance.", "leaf", "green"),
    starter_guide("life-genetics-u2", "Life Sciences", "Genetics", "Unit 2 · DNA, genes, and expression", "DNA stores sequence information; transcription produces RNA and translation uses codons to assemble a polypeptide. A mutation changes sequence, but its effect depends on location and context. Keep template strand, coding strand, and RNA direction distinct. Practice: transcribe a short coding-strand sequence and split the RNA into codons.", "leaf", "green"),
    starter_guide("humanities-communication-u1", "Humanities & Communication", "Communication Skills", "Unit 1 · Audience, purpose, and listening", "Effective communication starts by identifying audience, purpose, and context. Adapt vocabulary and detail without changing the evidence. Active listening includes paraphrasing, asking open questions, and checking understanding before responding. Practice: rewrite a technical notice for first-year students while preserving its date, place, and action.", "bookOpen", "blue"),
    starter_guide("humanities-communication-u2", "Humanities & Communication", "Communication Skills", "Unit 2 · Presentations and group discussion", "A focused presentation has a clear opening, a few connected points, and a concise close. Slides should support the speaker with readable labels and evidence rather than duplicate a script. In discussion, build on an idea and distinguish disagreement with a claim from criticism of a person. Practice: outline a three-minute explanation with one visual and one takeaway.", "bookOpen", "blue"),
    starter_guide("commerce-microeconomics-u1", "Commerce & Economics", "Microeconomics", "Unit 1 · Demand, supply, and equilibrium", "Demand and supply describe quantities buyers and sellers are willing to exchange at different prices, holding other factors fixed. Their intersection gives a market-clearing price and quantity in the basic model. A shift changes the curve; a price change moves along it. Practice: predict the effect of a supply disruption on equilibrium price and quantity.", "chart", "blue"),
    starter_guide("commerce-microeconomics-u2", "Commerce & Economics", "Microeconomics", "Unit 2 · Elasticity and consumer choice", "Price elasticity of demand measures percentage quantity response divided by percentage price change. Its magnitude depends on substitutes, time, and how narrowly a product is defined. Total revenue can rise or fall after a price change depending on elasticity. Practice: compare likely elasticity for tap water and a branded snack, and explain why.", "chart", "blue"),
    starter_guide("education-learning-u1", "Education", "Learning Sciences", "Unit 1 · How learning and memory work", "Working memory is limited, so break complex explanations into meaningful steps. Retrieval practice strengthens recall more reliably than rereading alone; spacing practice across time helps retention. Feedback is most useful when it identifies the next action. Practice: turn a one-hour rereading session into a spaced schedule with brief self-quizzes.", "bookOpen", "green"),
    starter_guide("education-learning-u2", "Education", "Learning Sciences", "Unit 2 · Inclusive teaching and assessment", "A learning objective names what a learner should be able to do and how success will be recognized. Align instruction and assessment to that objective. Multiple ways to access material and show understanding can reduce avoidable barriers while keeping the learning goal clear. Practice: rewrite a vague objective using an observable verb and one criterion.", "bookOpen", "green"),
    starter_guide("architecture-design-u1", "Architecture & Design", "Design Fundamentals", "Unit 1 · Form, function, and human scale", "Design decisions connect use, form, material, and context. Human-scale measurements help test whether a space supports movement, reach, rest, and accessibility. A circulation diagram can reveal conflicts before details are fixed. Practice: sketch a study-room layout and trace the path from entrance to desk without crossing a quiet zone.", "map", "amber"),
    starter_guide("architecture-design-u2", "Architecture & Design", "Design Fundamentals", "Unit 2 · Climate-responsive space", "Orientation, shade, ventilation, daylight, and thermal mass affect comfort and energy demand. Begin with local sun and wind patterns, then test passive strategies before adding mechanical systems. A design should also account for seasonal variation and occupant control. Practice: compare two window orientations and propose a shading strategy for afternoon sun.", "map", "amber"),
]


def initialize_database() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    with database() as conn:
        conn.executescript(SCHEMA)
        conn.execute("PRAGMA journal_mode = WAL")
        # Older prototypes inserted global sample records at every startup. Remove
        # only those known, unowned demo rows; real member posts remain untouched.
        conn.execute("DELETE FROM updates WHERE id IN ('u1','u2','u3','u4') AND poster_id IS NULL")
        conn.execute("DELETE FROM sharing_items WHERE id IN ('s1','s2','s3','s4','s5') AND poster_id IS NULL")
        # Refresh only the app-authored starter library so revised guides appear
        # after an upgrade; member-created resources are never removed here.
        conn.execute("DELETE FROM sharing_items WHERE id LIKE 'starter-%' AND poster_id IS NULL AND owner LIKE 'Campora AI%'")
        conn.execute("DELETE FROM food_listings WHERE id IN ('f1','f2','f3') AND poster_id IS NULL")
        conn.execute("DELETE FROM opportunities WHERE id IN ('k1','k2','k3','k4','k5','k6') AND poster_id IS NULL")
        conn.execute("DELETE FROM climate_locations WHERE id IN ('l1','l2','l3','l4')")
        conn.execute("DELETE FROM resource_readings WHERE source='Illustrative sample'")
        conn.execute("DELETE FROM resource_metrics WHERE source='Illustrative campus reading'")
        stamp = now_iso()
        conn.executemany(
            "INSERT INTO sharing_items(id,kind,title,owner,body,location,display_time,tags_json,icon,tone,quantity,resource_url,file_id,poster_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?, ?,NULL,NULL,?)",
            [(guide[0], "Study notes", guide[1], "Campora AI", guide[3], guide[4][0].replace("Department: ", "") + " · " + guide[4][1].replace("Subject: ", ""), "Curated guide", json.dumps(guide[4]), guide[7], guide[8], "5 min read", guide[6], stamp) for guide in STARTER_GUIDES],
        )
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (int(now_utc().timestamp()),))


def public_user(row: sqlite3.Row | dict | None) -> dict | None:
    if row is None:
        return None
    return {"id": row["id"], "name": row["name"], "email": row["email"], "role": row["role"]}


def new_session(user_id: str) -> tuple[str, int]:
    token = secrets.token_urlsafe(36)
    expiry = int((now_utc() + timedelta(days=SESSION_DAYS)).timestamp())
    digest = hashlib.sha256(token.encode("ascii")).hexdigest()
    with database() as conn:
        conn.execute("INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)", (digest, user_id, expiry, now_iso()))
    return token, expiry


def get_current_user(handler) -> dict | None:
    cookie = http.cookies.SimpleCookie()
    try:
        cookie.load(handler.headers.get("Cookie", ""))
    except http.cookies.CookieError:
        return None
    morsel = cookie.get(COOKIE_NAME)
    if not morsel:
        return None
    digest = hashlib.sha256(morsel.value.encode("ascii", "ignore")).hexdigest()
    with database() as conn:
        row = conn.execute(
            "SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>?",
            (digest, int(now_utc().timestamp())),
        ).fetchone()
    return public_user(row)


def create_cookie(token: str, expiry: int) -> str:
    max_age = max(0, expiry - int(now_utc().timestamp()))
    secure = "; Secure" if os.environ.get("CAMPORA_SECURE_COOKIES") == "1" else ""
    return f"{COOKIE_NAME}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}{secure}"


def clear_cookie() -> str:
    secure = "; Secure" if os.environ.get("CAMPORA_SECURE_COOKIES") == "1" else ""
    return f"{COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0{secure}"


def upload_file(user_id: str, filename: str, data: bytes, content_type: str) -> str:
    if not filename or not data:
        return ""
    if len(data) > MAX_UPLOAD_BYTES:
        raise ApiError(413, "Choose a file smaller than 10 MB.")
    safe_name = Path(filename.replace("\\", "/")).name
    extension = Path(safe_name).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise ApiError(415, "That file type is not supported. Use PDF, Office, text, JPG, or PNG files.")
    if len(safe_name) > 180:
        safe_name = safe_name[-180:]
    file_id = uuid.uuid4().hex
    disk_name = f"{file_id}{extension}"
    destination = UPLOAD_DIR / disk_name
    try:
        with destination.open("xb") as output:
            output.write(data)
        with database() as conn:
            conn.execute(
                "INSERT INTO files(id,original_filename,stored_path,content_type,uploaded_by,created_at) VALUES(?,?,?,?,?,?)",
                (file_id, safe_name, disk_name, content_type or mimetypes.guess_type(safe_name)[0] or "application/octet-stream", user_id, now_iso()),
            )
    except Exception:
        destination.unlink(missing_ok=True)
        raise
    return file_id


def normalize_public_url(value: str) -> str:
    if not value:
        return ""
    parsed = urlparse(value)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ApiError(400, "Enter a valid public HTTP or HTTPS link.")
    return value[:1200]


def row_file_fields(row: sqlite3.Row) -> dict:
    file_id = row["file_id"]
    return {
        "materialLink": row["resource_url"] or "",
        "fileUrl": f"/api/files/{file_id}" if file_id else "",
        "fileName": row["original_filename"] or "",
    }


def load_updates(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT x.*, f.original_filename FROM updates x LEFT JOIN files f ON f.id=x.file_id ORDER BY x.created_at DESC, x.rowid DESC").fetchall()
    return [{"id": row["id"], "category": row["category"], "title": row["title"], "body": row["body"], "author": row["author"], "time": row["display_time"], "icon": row["icon"], "tone": row["tone"], "label": row["label"], **row_file_fields(row)} for row in rows]


def load_sharing(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT x.*, f.original_filename FROM sharing_items x LEFT JOIN files f ON f.id=x.file_id ORDER BY x.created_at DESC, x.rowid DESC").fetchall()
    output = []
    for row in rows:
        try:
            tags = json.loads(row["tags_json"] or "[]")
        except json.JSONDecodeError:
            tags = []
        output.append({"id": row["id"], "kind": row["kind"], "title": row["title"], "owner": row["owner"], "body": row["body"], "location": row["location"], "time": row["display_time"], "tags": tags, "icon": row["icon"], "tone": row["tone"], "quantity": row["quantity"], **row_file_fields(row)})
    return output


def pdf_ascii(value: str) -> str:
    substitutions = {
        "λ": "lambda", "Σ": "Sigma", "μ": "mu", "µ": "mu", "θ": "theta",
        "×": " x ", "−": "-", "–": "-", "—": "-", "’": "'", "‘": "'",
        "“": '"', "”": '"', "·": " - ", "½": "1/2", "→": " -> ",
        "≤": "<=", "≥": ">=", "′": "'", "°": " degrees",
    }
    text = str(value or "")
    for source, replacement in substitutions.items():
        text = text.replace(source, replacement)
    return text.encode("ascii", "ignore").decode("ascii")


def pdf_literal(value: str) -> str:
    return pdf_ascii(value).replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)").replace("\r", " ").replace("\n", " ")


def pdf_topic_title(sentence: str, fallback: str) -> str:
    verbs = re.search(r"\b(?:is|are|was|were|means?|measures?|stores?|describes?|shows?|includes?|affects?|depends?|uses?|follows?|gives?|produces?|creates?|forms?|occurs?|transfers?|moves?|states?|contains?|links?|records?|requires?|reduces?|increases?|provides?|determines?|keeps?|helps?|connects?|captures?|supports?|begins?|starts?|ends?|remains?|becomes?|represents?|indicates?|occurs?|applies?|combines?|designed|choose|check|draw|record|classify|compare|identify|solve|sketch|predict|trace|align|adapt|keep|use|apply|select|test|mark|name|write|calculate|explain|distinguish|consider|account|depend|vary|can|should)\b", sentence, re.I)
    prefix = sentence[:verbs.start()] if verbs else re.split(r"[,;:]", sentence, maxsplit=1)[0]
    words = re.findall(r"[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*", prefix)
    while words and words[0].lower() in {"a", "an", "the", "for", "when", "while", "if"}:
        words.pop(0)
    if not words:
        return fallback
    words = words[:6]
    return " ".join(word.upper() if len(word) <= 3 and word.isupper() else word[:1].upper() + word[1:] for word in words)


def make_notes_pdf(subject: str, department: str, chapters: list[dict]) -> bytes:
    page_width, page_height = 595, 842
    pages: list[list[str]] = []
    commands: list[str] = []
    y = 0

    def text_line(value: str, x: int, baseline: int, size: int = 10, bold: bool = False, color: tuple[float, float, float] = (0.16, 0.23, 0.20)):
        font = "F2" if bold else "F1"
        commands.append(f"{color[0]:.2f} {color[1]:.2f} {color[2]:.2f} rg BT /{font} {size} Tf 1 0 0 1 {x} {baseline} Tm ({pdf_literal(value)}) Tj ET")

    def rule(baseline: int):
        commands.append(f"0.82 0.87 0.83 RG 0.7 w 48 {baseline} m 547 {baseline} l S")

    def new_page(first: bool = False):
        nonlocal commands, y
        commands = []
        pages.append(commands)
        if first:
            text_line("CAMPORA STUDY LIBRARY", 48, 800, 9, True, (0.18, 0.42, 0.34))
            text_line(subject, 48, 770, 22, True, (0.12, 0.22, 0.18))
            text_line(department, 48, 749, 10, False, (0.37, 0.44, 0.40))
            rule(733)
            y = 710
        else:
            text_line("CAMPORA STUDY LIBRARY", 48, 806, 8, True, (0.18, 0.42, 0.34))
            text_line(subject, 48, 788, 9, False, (0.37, 0.44, 0.40))
            rule(776)
            y = 750

    new_page(first=True)
    for line in textwrap.wrap(pdf_ascii("AI-created starter notes organized by unit and topic. Use your institution's official syllabus to confirm coverage and unit order."), width=96):
        text_line(line, 48, y, 9, False, (0.37, 0.44, 0.40))
        y -= 14
    y -= 14

    for chapter_index, chapter in enumerate(chapters, start=1):
        if y < 105:
            new_page()
        unit = pdf_ascii(chapter.get("unit") or f"Topic set {chapter_index}")
        text_line(unit, 48, y, 15, True, (0.13, 0.38, 0.30))
        y -= 22
        body = str(chapter.get("body") or "").strip()
        practice_match = re.search(r"\bPractice:\s*", body, re.I)
        practice = ""
        if practice_match:
            practice = body[practice_match.end():].strip()
            body = body[:practice_match.start()].strip()
        concepts = [piece.strip() for piece in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9])|;\s*", body) if piece.strip()]
        seen_titles: dict[str, int] = {}
        for topic_index, concept in enumerate(concepts, start=1):
            title = pdf_ascii(pdf_topic_title(concept, f"Topic {topic_index}"))
            seen_titles[title] = seen_titles.get(title, 0) + 1
            if seen_titles[title] > 1:
                title = f"{title} ({seen_titles[title]})"
            if y < 92:
                new_page()
            text_line(title, 54, y, 11, True, (0.18, 0.42, 0.34))
            y -= 16
            wrapped = textwrap.wrap(pdf_ascii(concept), width=94, break_long_words=True, break_on_hyphens=False) or [""]
            for line in wrapped:
                if y < 70:
                    new_page()
                text_line(line, 54, y, 9)
                y -= 13
            y -= 5
        if practice:
            if y < 92:
                new_page()
            text_line("Practice", 54, y, 11, True, (0.70, 0.38, 0.12))
            y -= 16
            for line in textwrap.wrap(pdf_ascii(practice), width=94, break_long_words=True, break_on_hyphens=False):
                if y < 70:
                    new_page()
                text_line(line, 54, y, 9)
                y -= 13
        y -= 22

    total_pages = len(pages)
    for index, page_commands in enumerate(pages, start=1):
        page_commands.append(f"0.82 0.87 0.83 RG 0.7 w 48 56 m 547 56 l S")
        page_commands.append(f"0.43 0.49 0.45 rg BT /F1 8 Tf 1 0 0 1 48 39 Tm (Campora AI study aid - confirm against your official syllabus) Tj ET")
        page_commands.append(f"0.43 0.49 0.45 rg BT /F1 8 Tf 1 0 0 1 512 39 Tm (Page {index} of {total_pages}) Tj ET")

    page_ids = [6 + 2 * index for index in range(total_pages)]
    objects: list[bytes] = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        ("<< /Type /Pages /Kids [" + " ".join(f"{page_id} 0 R" for page_id in page_ids) + f"] /Count {total_pages} >>").encode("ascii"),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    ]
    for index, page_commands in enumerate(pages):
        stream = ("\n".join(page_commands) + "\n").encode("ascii")
        stream_id = 5 + 2 * index
        page_id = stream_id + 1
        objects.append(f"<< /Length {len(stream)} >>\nstream\n".encode("ascii") + stream + b"endstream")
        objects.append(f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {page_width} {page_height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents {stream_id} 0 R >>".encode("ascii"))

    output = bytearray(b"%PDF-1.4\n% Campora\n")
    offsets = [0]
    for object_id, obj in enumerate(objects, start=1):
        offsets.append(len(output))
        output.extend(f"{object_id} 0 obj\n".encode("ascii"))
        output.extend(obj)
        output.extend(b"\nendobj\n")
    xref_offset = len(output)
    output.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    output.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    output.extend(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF".encode("ascii"))
    return bytes(output)


def load_food(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT x.*, f.original_filename FROM food_listings x LEFT JOIN files f ON f.id=x.file_id ORDER BY x.created_at DESC, x.rowid DESC").fetchall()
    return [{"id": row["id"], "title": row["title"], "org": row["organization"], "body": row["body"], "quantity": row["quantity"], "time": row["pickup_time"], "location": row["location"], "emoji": row["emoji"], "tag": row["tag"], **row_file_fields(row)} for row in rows]


def load_skills(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT x.*, f.original_filename FROM opportunities x LEFT JOIN files f ON f.id=x.file_id ORDER BY x.created_at DESC, x.rowid DESC").fetchall()
    output = []
    for row in rows:
        try:
            tags = json.loads(row["tags_json"] or "[]")
        except json.JSONDecodeError:
            tags = []
        output.append({"id": row["id"], "category": row["category"], "title": row["title"], "org": row["organization"], "body": row["body"], "tags": tags, "deadline": row["deadline"], "icon": row["icon"], "tone": row["tone"], "action": row["action"], **row_file_fields(row)})
    return output


def pulse_data(conn: sqlite3.Connection) -> dict:
    metric_rows = conn.execute("SELECT metric,value,unit,display_value,source,is_sample,updated_at FROM resource_metrics").fetchall()
    metrics = {row["metric"]: {"value": row["value"], "unit": row["unit"], "display": row["display_value"], "source": row["source"], "sample": bool(row["is_sample"]), "updatedAt": row["updated_at"]} for row in metric_rows}
    readings = conn.execute("SELECT label,value,unit,source FROM resource_readings WHERE metric='energy' ORDER BY id DESC LIMIT 7").fetchall()
    readings = list(reversed(readings))
    return {"metrics": metrics, "energy": [row["value"] for row in readings], "labels": [row["label"] for row in readings], "sample": any(item["sample"] for item in metrics.values()), "energySample": metrics.get("energy", {}).get("sample", True)}


def bootstrap_data(user: dict) -> dict:
    with database() as conn:
        updates = load_updates(conn)
        sharing = load_sharing(conn)
        food = load_food(conn)
        skills = load_skills(conn)
        locations = [dict(row) for row in conn.execute("SELECT id,title,detail,distance,icon,is_open FROM climate_locations ORDER BY title").fetchall()]
        claimed = [row[0] for row in conn.execute("SELECT listing_id FROM food_claims WHERE user_id=?", (user["id"],)).fetchall()]
        saved = [row[0] for row in conn.execute("SELECT opportunity_id FROM saved_opportunities WHERE user_id=?", (user["id"],)).fetchall()]
        counts = {
            "updates": conn.execute("SELECT COUNT(*) FROM updates").fetchone()[0],
            "shares": conn.execute("SELECT COUNT(*) FROM sharing_items").fetchone()[0],
            "foodListings": conn.execute("SELECT COUNT(*) FROM food_listings").fetchone()[0],
            "opportunities": conn.execute("SELECT COUNT(*) FROM opportunities").fetchone()[0],
            "users": conn.execute("SELECT COUNT(*) FROM users").fetchone()[0],
        }
        pulse = pulse_data(conn)
    return {"user": user, "updates": updates, "sharingItems": sharing, "foodItems": food, "skills": skills, "locations": locations, "claimedFood": claimed, "savedSkills": saved, "counts": counts, "pulse": pulse}


def all_search_records(conn: sqlite3.Connection) -> list[dict]:
    records = []
    for row in load_updates(conn):
        records.append({"title": row["title"], "body": row["body"], "type": "Campus update", "meta": f"{row['category']} · {row['author']}", "icon": row["icon"], "tone": row["tone"], "view": "updates", "corpus": f"{row['title']} {row['body']} {row['category']} {row['author']}"})
    for row in load_sharing(conn):
        records.append({"title": row["title"], "body": row["body"], "type": row["kind"], "meta": f"{row['owner']} · {row['location']}", "icon": row["icon"], "tone": row["tone"], "view": "sharing", "corpus": f"{row['title']} {row['body']} {row['kind']} {' '.join(row['tags'])} {row['owner']} {row['location']}"})
    for row in load_food(conn):
        records.append({"title": row["title"], "body": f"{row['body']} {row['quantity']} · {row['location']}", "type": "Food pickup", "meta": f"{row['org']} · {row['time']}", "icon": "utensils", "tone": "amber", "view": "food", "corpus": f"{row['title']} {row['body']} {row['quantity']} {row['org']} {row['location']} food surplus meals"})
    for row in load_skills(conn):
        records.append({"title": row["title"], "body": row["body"], "type": row["category"], "meta": f"{row['org']} · {row['deadline']}", "icon": row["icon"], "tone": row["tone"], "view": "skills", "corpus": f"{row['title']} {row['body']} {row['org']} {row['category']} {' '.join(row['tags'])}"})
    rows = conn.execute("SELECT title,detail,distance,icon FROM climate_locations WHERE is_open=1").fetchall()
    for row in rows:
        records.append({"title": row["title"], "body": row["detail"], "type": "Climate resource", "meta": row["distance"], "icon": row["icon"], "tone": "green", "view": "climate", "corpus": f"{row['title']} {row['detail']} climate heat shade cooling water refill"})
    records.extend([
        {"title": "CampusPulse resource dashboard", "body": "Add verified energy, water, or waste readings to see campus trends.", "type": "CampusPulse", "meta": "Energy · Water · Waste", "icon": "chart", "tone": "blue", "view": "pulse", "corpus": "energy water waste resources meter campus pulse electricity sustainability"},
        {"title": "CoolBlock climate dashboard", "body": "Open community space for heat notices, cooling spaces, refill points, and check-ins.", "type": "CoolBlock", "meta": "Climate readiness", "icon": "sun", "tone": "amber", "view": "climate", "corpus": "climate heat alert coolblock cooling hot weather"},
    ])
    return records


STOP_WORDS = {"the", "and", "for", "with", "can", "you", "find", "show", "me", "open", "near", "campus", "please", "to", "a", "an", "in", "on", "of", "my", "some", "where", "what", "is", "are", "hey"}


def search_records(query: str, conn: sqlite3.Connection) -> list[dict]:
    words = [word for word in re.findall(r"[a-z0-9]+", query.lower()) if len(word) > 2 and word not in STOP_WORDS]
    if not words:
        return []
    records = all_search_records(conn)
    ranked = []
    for item in records:
        corpus = item["corpus"].lower()
        score = sum(1 for word in words if word in corpus)
        if score:
            record = {key: value for key, value in item.items() if key != "corpus"}
            record["score"] = score
            ranked.append(record)
    return sorted(ranked, key=lambda record: (-record["score"], record["title"].lower()))[:20]


def weather_ssl_context() -> ssl.SSLContext:
    """Use Python's CA bundle, falling back to macOS's system CA bundle."""
    paths = ssl.get_default_verify_paths()
    if paths.cafile and os.path.isfile(paths.cafile):
        return ssl.create_default_context(cafile=paths.cafile)
    if paths.capath and os.path.isdir(paths.capath):
        return ssl.create_default_context(capath=paths.capath)
    macos_ca_bundle = Path("/etc/ssl/cert.pem")
    if macos_ca_bundle.is_file():
        return ssl.create_default_context(cafile=str(macos_ca_bundle))
    return ssl.create_default_context()


def open_meteo_json(url: str) -> dict:
    request = Request(url, headers={"User-Agent": "Campora/1.0 weather dashboard"})
    try:
        with urlopen(request, timeout=8, context=weather_ssl_context()) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except HTTPError as error:
        raise ApiError(502, f"The weather provider returned HTTP {error.code}. Please try again shortly.") from error
    except (URLError, TimeoutError, OSError) as error:
        raise ApiError(502, "Could not reach the weather provider. Check the server's internet connection and try again.") from error
    except (json.JSONDecodeError, UnicodeDecodeError) as error:
        raise ApiError(502, "The weather provider returned an unreadable response.") from error
    if not isinstance(payload, dict):
        raise ApiError(502, "The weather provider returned an unexpected response.")
    if payload.get("error"):
        raise ApiError(502, str(payload.get("reason") or "The weather provider rejected this request.")[:180])
    return payload


def weather_forecast(location_query: str) -> dict:
    location_query = validate_text(location_query, "Location", 2, 120)
    search_url = "https://geocoding-api.open-meteo.com/v1/search?" + urlencode({"name": location_query, "count": 5, "language": "en", "format": "json"})
    places = open_meteo_json(search_url).get("results") or []
    if not places:
        raise ApiError(404, f"No weather location matched “{location_query}”. Try adding its state, region, or country.")
    place = places[0]
    latitude = place.get("latitude")
    longitude = place.get("longitude")
    if not isinstance(latitude, (int, float)) or not isinstance(longitude, (int, float)):
        raise ApiError(502, "The location search returned no usable coordinates.")
    label_parts = [place.get("name"), place.get("admin1"), place.get("country")]
    label = ", ".join(dict.fromkeys(str(part).strip() for part in label_parts if part and str(part).strip()))
    forecast_query = urlencode({
        "latitude": latitude,
        "longitude": longitude,
        "current": "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m",
        "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
        "temperature_unit": "celsius",
        "wind_speed_unit": "kmh",
        "timezone": place.get("timezone") or "auto",
        "forecast_days": 5,
    })
    data = open_meteo_json("https://api.open-meteo.com/v1/forecast?" + forecast_query)
    current = data.get("current") or {}
    daily = data.get("daily") or {}
    required_daily = ("time", "weather_code", "temperature_2m_max", "temperature_2m_min", "precipitation_probability_max")
    if not current or any(key not in daily for key in required_daily):
        raise ApiError(502, "The weather provider did not return the requested forecast fields.")
    forecasts = []
    for index, date in enumerate(daily["time"][:5]):
        forecasts.append({
            "date": date,
            "weatherCode": daily["weather_code"][index],
            "temperatureMax": daily["temperature_2m_max"][index],
            "temperatureMin": daily["temperature_2m_min"][index],
            "precipitationProbability": daily["precipitation_probability_max"][index],
        })
    units = data.get("current_units") or {}
    return {
        "location": {"label": label or location_query, "timezone": data.get("timezone") or place.get("timezone") or ""},
        "current": {
            "time": current.get("time"),
            "temperature": current.get("temperature_2m"),
            "feelsLike": current.get("apparent_temperature"),
            "humidity": current.get("relative_humidity_2m"),
            "windSpeed": current.get("wind_speed_10m"),
            "precipitation": current.get("precipitation"),
            "weatherCode": current.get("weather_code"),
            "isDay": bool(current.get("is_day", 1)),
            "temperatureUnit": units.get("temperature_2m", "°C"),
            "windSpeedUnit": units.get("wind_speed_10m", "km/h"),
        },
        "daily": forecasts,
        "provider": "Open-Meteo",
    }


ROUTE_ALIASES = {
    "overview": ["home dashboard", "overview", "home"],
    "updates": ["campus updates", "campus updates dashboard", "campus bulletin", "updates", "announcements", "news", "events"],
    "sharing": ["study and reuse", "study reuse", "study and rescue", "study notes dashboard", "study dashboard", "study library", "notes", "books", "textbooks", "study material", "sharing", "reuse"],
    "food": ["food rescue", "food rescue dashboard", "foodloop", "food loop", "surplus food", "food pickup", "food"],
    "skills": ["skillbridge", "skill bridge", "skill builder", "skill builder bridge", "skills dashboard", "mentor", "mentors", "scholarship", "scholarships", "free courses", "jobs", "opportunities"],
    "climate": ["coolblock", "cool blocks", "cool block", "goal block", "cold block", "coolblock dashboard", "cool block dashboard", "climate dashboard", "climate readiness", "climate", "heat", "cooling", "refill points", "cool spaces"],
    "pulse": ["campuspulse", "campuspulse dashboard", "campus pulse", "campus pulse dashboard", "resource dashboard", "energy dashboard", "energy", "water use", "waste dashboard"],
}


def classify_share_command(message: str) -> dict | None:
    """Turn a clear add/share command into a small, publishable content draft."""
    query = message.strip()
    lower = query.casefold()
    add_intent = re.search(r"\b(add|upload|share|post|publish|put|submit|save|record|announce|list)\b|(?:जोड़|डाल|अपलोड|शेयर|पोस्ट|प्रकाशित|जमा|दर्ज|साझा)", lower)
    if not add_intent:
        return None

    matchers = {
        "pulse": r"campuspulse|campus pulse|energy|water saved|water use|waste|resource reading|meter|ऊर्जा|बिजली|पानी बच|कचरा|मीटर",
        "climate": r"coolblock|cool block|climate|heat|cooling|refill|cool space|जलवायु|गर्मी|मौसम|ठंडा|पानी भर",
        "skills": r"skillbridge|skill bridge|skills?|mentor|scholarship|free course|internship|\bjobs?\b|कौशल|मेंटर|छात्रवृत्ति|कोर्स|नौकरी",
        "food": r"food rescue|foodloop|surplus food|\bfood\b|\bmeals?\b|cafeteria|produce|bakery|खाना|भोजन|मील",
        "study": r"study and reuse|study & reuse|study material|study notes|\bnotes?\b|\btextbooks?\b|\bbooks?\b|पढ़ाई|नोट्स|किताब|अध्ययन सामग्री",
        "updates": r"campus updates?|college updates?|\bupdates?\b|\bannouncements?\b|\bevents?\b|\bnotices?\b|कॉलेज अपडेट|कैम्पस अपडेट|अपडेट|सूचना|घोषणा|कार्यक्रम",
    }
    target = next((name for name, pattern in matchers.items() if re.search(pattern, lower)), None)
    if target is None:
        return None

    body = re.sub(r"^(?:please\s+)?(?:can you\s+)?(?:i have\s+|i've got\s+)?(?:add|upload|share|post|publish|put|submit|save|record|announce|list|जोड़\S*|डाल\S*|अपलोड\S*|शेयर\S*|पोस्ट\S*)\s+", "", query, flags=re.I)
    body = re.sub(r"\b(?:add|upload|share|post|publish|put|submit|save|जोड़\S*|डाल\S*|अपलोड\S*|शेयर\S*|पोस्ट\S*)\s+(?:this|it|that|इसे|इसको)\b", "", body, flags=re.I)
    body = re.sub(r"\b(?:to|under|in)\s+(?:the\s+)?(?:study and reuse|study & reuse|study|food rescue|foodloop|skillbridge|coolblock|campuspulse|campus pulse|campus updates?)\b", "", body, flags=re.I)
    body = re.sub(r"\s+", " ", body).strip(" ,.;:-")
    if not body or re.fullmatch(r"(?:this|it|that|इसे|इसको)?", body, flags=re.I):
        body = "Shared with the campus community."

    if target == "pulse":
        numeric = re.search(r"(\d+(?:\.\d+)?)\s*(kwh|kilowatt(?:\s|-)?hours?|lit(?:er|re)s?|l\b|kg|kilograms?|%|percent(?:age)?|items?)", lower)
        if not numeric:
            return {"action": "reply", "message": "For CampusPulse, say a number and unit too, for example: ‘Record 120 kilowatt hours of energy.’"}
        unit = numeric.group(2)
        if unit in {"kwh", "l", "kg", "%", "items"} or unit.startswith("kilowatt"):
            metric = "energy" if unit == "kwh" or unit.startswith("kilowatt") else None
        else:
            metric = None
        if metric is None:
            if unit.startswith("lit") or unit == "l":
                metric = "water_saved" if re.search(r"save|saved|conserv|बच", lower) else "water_saved"
            elif unit == "kg" or unit.startswith("kilogram"):
                metric = "food_rescued" if re.search(r"food|meal|खाना|भोजन", lower) else "waste_diverted"
            elif unit == "%" or unit.startswith("percent"):
                metric = "waste_diverted"
            else:
                metric = "reusables"
        return {"action": "record_reading", "metric": metric, "value": float(numeric.group(1)), "label": "Voice entry", "message": "I matched that to CampusPulse and saved the reading."}

    # A spoken note description can be posted immediately. Ask the member to
    # choose a file only when they clearly refer to an attachment or file type.
    voice_file = bool(re.search(r"\b(attach|attached|file|pdf|docx?|pptx?|document|choose|select|image|jpg|png)\b|फ़ाइल|फाइल|दस्तावेज़", lower))
    if target == "study":
        kind, category, view = "study", "Study notes", "sharing"
        subject = re.search(r"\b([a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*){0,2})\s+(?:study\s+)?notes?\b", lower)
        title = f"{subject.group(1).title()} notes" if subject else "Study notes"
        quantity = "Digital copy"
        department = next((label for pattern, label in [
            (r"\b(?:cse|computer science|information technology|\bit\b)\b", "Computer Science & IT"),
            (r"\b(?:ece|electronics and communication)\b", "Electronics & Communication"),
            (r"\b(?:mechanical|mech)\b", "Mechanical Engineering"),
            (r"\b(?:civil)\b", "Civil Engineering"),
            (r"\b(?:electrical|eee)\b", "Electrical Engineering"),
            (r"\b(?:mathematics|maths?)\b", "Mathematics"),
            (r"\b(?:physics)\b", "Physics"),
            (r"\b(?:chemistry)\b", "Chemistry"),
            (r"\b(?:biology|life sciences?)\b", "Life Sciences"),
            (r"\b(?:environmental studies|ecology)\b", "Environmental Studies"),
            (r"\b(?:business|management|commerce|economics)\b", "Business & Management"),
            (r"\b(?:humanities|communication|writing|literature)\b", "Humanities & Communication"),
        ] if re.search(pattern, lower)), "General Studies")
        course = next((label for pattern, label in [
            (r"data structures?(?: and algorithms)?|\bdsa\b", "Data Structures & Algorithms"),
            (r"programming fundamentals?|programming for problem solving|\bc programming\b", "Programming Fundamentals"),
            (r"linear algebra", "Linear Algebra"),
            (r"calculus", "Calculus"),
            (r"engineering mathematics|\bmaths?(?:ematics)?\s*(?:i|1)\b", "Mathematics"),
            (r"electronic devices|semiconductor", "Electronic Devices"),
            (r"basic electrical", "Circuit Analysis"),
            (r"engineering mechanics|\bmechanics\b", "Engineering Mechanics"),
            (r"surveying|geomatics", "Surveying & Geomatics"),
            (r"circuit analysis|kirchhoff", "Circuit Analysis"),
            (r"ecology|sustainability", "Ecology & Sustainability"),
            (r"operations management", "Operations Management"),
            (r"cell biology", "Cell Biology"),
            (r"academic writing", "Academic Writing"),
        ] if re.search(pattern, lower)), "Study notes")
        unit = re.search(r"\bunit\s*([0-9ivx]+)\b(?:\s*[:,-]\s*([^,.!?]{2,60}))?", lower)
        tags = [f"Department: {department}", f"Subject: {course}"]
        if unit:
            tags.append(f"Unit: {unit.group(1).upper()}" + (f" · {unit.group(2).strip().title()}" if unit.group(2) else ""))
    elif target == "food":
        kind, view = "food", "food"
        food_kind = "Prepared meals" if re.search(r"meal|prepared|खाना|भोजन", lower) else ("Produce" if re.search(r"produce|vegetable|fruit|सब्ज|फल", lower) else "Other")
        category = food_kind
        quantity_match = re.search(r"\b\d+\s+(?:meals?|portions?|boxes?|crates?)\b", lower)
        quantity = quantity_match.group(0) if quantity_match else "Pickup details to confirm"
        title = quantity.title() if quantity_match else "Food available to share"
    elif target == "skills":
        kind, view = "skill", "skills"
        category = "Scholarships" if re.search(r"scholarship|छात्रवृत्ति", lower) else ("Jobs" if re.search(r"\bjob|internship|नौकरी", lower) else ("Free courses" if re.search(r"course|कोर्स", lower) else "Mentors"))
        topic = re.search(r"\b(?:about|for|on)\s+([a-z][a-z0-9 -]{1,40})", lower)
        title = topic.group(1).strip().title() if topic else category
        quantity = "Campus opportunity"
    else:
        kind, view = "update", "updates"
        tags = []
        category = "Notice" if target == "climate" or re.search(r"notice|सूचना", lower) else ("Event" if re.search(r"event|कार्यक्रम", lower) else "Announcement")
        title = "CoolBlock climate update" if target == "climate" else "Campus update"
        topic = re.search(r"(?:update|notice|event|announcement)\s+(?:about|on|for|that|saying)\s+(.{2,80})", body, flags=re.I)
        if topic:
            title = topic.group(1).strip().rstrip(".,!?;").split(" ")[:8]
            title = " ".join(title).strip().capitalize()
        quantity = "Campus update"

    location_match = re.search(r"\b(?:at|near)\s+([a-z0-9][\w -]{1,60})", lower)
    location = location_match.group(1).strip().title() if location_match else "Campus community"
    return {
        "action": "create_content",
        "type": kind,
        "category": category,
        "title": title[:120],
        "body": body[:420],
        "quantity": quantity[:100],
        "location": location[:180],
        "view": view,
        "tags": tags if target == "study" else [],
        "requiresFile": voice_file,
        "message": f"I sorted that into { {'study': 'Study & reuse', 'food': 'Food Rescue', 'skill': 'SkillBridge', 'update': 'campus updates'}[kind] }." + (" Choose your file to attach, or publish the voice description as text." if voice_file else " I’m adding it now."),
    }


def handle_assistant(message: str, conn: sqlite3.Connection) -> dict:
    query = message.strip()
    lower = query.lower()
    if not query:
        return {"action": "reply", "message": "Ask me to find study material, food pickups, mentors, scholarships, campus updates, or climate resources. You can also say “open CampusPulse”."}
    if re.search(r"\b(help|what can you do|commands)\b", lower):
        return {"action": "reply", "message": "I can open each campus dashboard or search study notes, events, food pickups, mentors, courses, scholarships, jobs, and climate resources. Try “open SkillBridge” or “find biology notes”."}
    share_draft = classify_share_command(query)
    if share_draft:
        return share_draft
    route = None
    normalized = re.sub(r"[^a-z0-9 ]", " ", lower)
    normalized = re.sub(r"\s+", " ", normalized).strip()
    for view, aliases in ROUTE_ALIASES.items():
        if any(alias == normalized or alias in normalized for alias in aliases):
            route = view
            break
    search_intent = re.search(r"\b(search|find|look for|locate|match me|show matching)\b", lower)
    navigation_intent = re.search(r"\b(open|switch|go|take me|navigate|change|show|display|view|bring up|dashboard|section|page|tab)\b", lower)
    if route and not search_intent and (navigation_intent or any(normalized == alias for alias_list in ROUTE_ALIASES.values() for alias in alias_list)):
        labels = {"overview": "Home dashboard", "updates": "Campus updates", "sharing": "Study & reuse", "food": "Food Rescue", "skills": "SkillBridge", "climate": "CoolBlock", "pulse": "CampusPulse"}
        return {"action": "navigate", "view": route, "message": f"Opening {labels[route]}."}
    cleaned = re.sub(r"^(please\s+)?(can you\s+)?(search for|search|find|look for|locate|show matching|show me)\s+", "", query, flags=re.I).strip()
    results = search_records(cleaned or query, conn)
    if results:
        return {"action": "search", "query": cleaned or query, "results": results, "message": f"I found {len(results)} { 'match' if len(results) == 1 else 'matches' } for “{cleaned or query}”. I’ve opened the results."}
    return {"action": "search", "query": cleaned or query, "results": [], "message": f"I couldn’t find a close match for “{cleaned or query}”. Try a course, topic, item, or campus place."}


def validate_text(value, label: str, minimum: int = 1, maximum: int = 500) -> str:
    text = str(value or "").strip()
    if len(text) < minimum:
        raise ApiError(400, f"{label} is required.")
    if len(text) > maximum:
        raise ApiError(400, f"{label} must be {maximum} characters or fewer.")
    return text


class CamporaHandler(SimpleHTTPRequestHandler):
    server_version = "CamporaLocal/1.0"
    sys_version = ""

    def log_message(self, fmt, *args):
        # Keep local logs useful without printing request bodies or user data.
        super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("X-Frame-Options", "DENY")
        origin = self.headers.get("Origin", "").rstrip("/")
        if origin in FRONTEND_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Credentials", "true")
            self.send_header("Vary", "Origin")
        super().end_headers()

    def send_json(self, status: int, payload: dict, extra_headers: list[tuple[str, str]] | None = None):
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for key, value in extra_headers:
                self.send_header(key, value)
        self.end_headers()
        self.wfile.write(body)

    def api_error(self, error: ApiError):
        self.send_json(error.status, {"error": error.message})

    def read_body(self) -> tuple[dict, tuple[str, bytes, str] | None]:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ApiError(400, "Invalid request length.")
        if length < 0 or length > MAX_REQUEST_BYTES:
            raise ApiError(413, "Request is too large. The maximum upload size is 10 MB.")
        raw = self.rfile.read(length) if length else b""
        content_type = self.headers.get("Content-Type", "")
        if content_type.startswith("multipart/form-data"):
            header = b"MIME-Version: 1.0\r\nContent-Type: " + content_type.encode("ascii", "replace") + b"\r\n\r\n"
            try:
                message = BytesParser(policy=policy.default).parsebytes(header + raw)
            except Exception:
                raise ApiError(400, "Could not read the uploaded form.")
            fields = {}
            uploaded = None
            for part in message.iter_parts():
                field_name = part.get_param("name", header="content-disposition")
                filename = part.get_filename()
                data = part.get_payload(decode=True) or b""
                if filename is not None:
                    if filename and data:
                        uploaded = (filename, data, part.get_content_type())
                    continue
                if field_name:
                    charset = part.get_content_charset() or "utf-8"
                    try:
                        fields[field_name] = data.decode(charset)
                    except (LookupError, UnicodeDecodeError):
                        fields[field_name] = data.decode("utf-8", "replace")
            return fields, uploaded
        if not raw:
            return {}, None
        if "application/json" not in content_type:
            raise ApiError(415, "Send JSON or a multipart form.")
        try:
            data = json.loads(raw.decode("utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError):
            raise ApiError(400, "Invalid JSON body.")
        if not isinstance(data, dict):
            raise ApiError(400, "Request body must be an object.")
        return data, None

    def require_same_origin(self):
        origin = self.headers.get("Origin")
        if not origin:
            return
        parsed = urlparse(origin)
        if parsed.netloc.lower() != self.headers.get("Host", "").lower() and origin.rstrip("/") not in FRONTEND_ORIGINS:
            raise ApiError(403, "Cross-origin requests are not allowed.")

    def require_user(self) -> dict:
        user = get_current_user(self)
        if not user:
            raise ApiError(401, "Sign in to use this campus feature.")
        return user

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        try:
            if path == "/api/health":
                self.send_json(200, {"ok": True, "service": "Campora"})
            elif path == "/api/session":
                self.send_json(200, {"user": get_current_user(self)})
            elif path == "/api/bootstrap":
                self.send_json(200, bootstrap_data(self.require_user()))
            elif path in {"/api/updates", "/api/sharing", "/api/food", "/api/skills"}:
                self.require_user()
                with database() as conn:
                    loader = {"/api/updates": load_updates, "/api/sharing": load_sharing, "/api/food": load_food, "/api/skills": load_skills}[path]
                    self.send_json(200, {"items": loader(conn)})
            elif path == "/api/search":
                user = self.require_user()
                del user
                query = parse_qs(parsed.query).get("q", [""])[0]
                with database() as conn:
                    self.send_json(200, {"query": query, "results": search_records(query, conn)})
            elif path == "/api/weather":
                self.require_user()
                location_query = parse_qs(parsed.query).get("location", [""])[0]
                self.send_json(200, weather_forecast(location_query))
            elif path.startswith("/api/files/"):
                self.serve_file(path.rsplit("/", 1)[-1])
            elif path.startswith("/api/notes/") and path.endswith(".pdf"):
                self.serve_notes_pdf(path[len("/api/notes/"):-len(".pdf")])
            elif path == "/config.js":
                self.send_json_config()
            elif path in {"/", "/index.html", "/app.js", "/styles.css"}:
                self.serve_static("index.html" if path in {"/", "/index.html"} else path.lstrip("/"))
            else:
                raise ApiError(404, "That page or API route was not found.")
        except ApiError as error:
            self.api_error(error)
        except Exception:
            traceback.print_exc()
            self.send_json(500, {"error": "The server could not complete that request."})

    def serve_static(self, filename: str):
        path = (ROOT / filename).resolve()
        if path.parent != ROOT or not path.is_file():
            raise ApiError(404, "File not found.")
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if path.suffix == ".js":
            content_type = "text/javascript"
        data = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", f"{content_type}; charset=utf-8" if content_type.startswith("text/") else content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def send_json_config(self):
        body = b"window.CAMPORA_API_BASE = '';\n"
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def serve_file(self, file_id: str):
        self.require_user()
        if not re.fullmatch(r"[a-f0-9]{32}", file_id):
            raise ApiError(404, "File not found.")
        with database() as conn:
            row = conn.execute("SELECT original_filename,stored_path FROM files WHERE id=?", (file_id,)).fetchone()
        if not row:
            raise ApiError(404, "File not found.")
        path = (UPLOAD_DIR / row["stored_path"]).resolve()
        if path.parent != UPLOAD_DIR.resolve() or not path.is_file():
            raise ApiError(404, "File not found.")
        data = path.read_bytes()
        filename = quote(row["original_filename"], safe="")
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{filename}")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "private, no-store")
        self.end_headers()
        self.wfile.write(data)

    def serve_notes_pdf(self, note_id: str):
        self.require_user()
        with database() as conn:
            notes = [item for item in load_sharing(conn) if item["kind"] == "Study notes"]
        selected = next((item for item in notes if item["id"] == note_id), None)
        if not selected:
            raise ApiError(404, "Study note not found.")
        tags = selected.get("tags") or []
        department = next((tag.split(":", 1)[1].strip() for tag in tags if tag.startswith("Department:")), "General studies")
        subject = next((tag.split(":", 1)[1].strip() for tag in tags if tag.startswith("Subject:")), "").strip()
        if not subject:
            subject = re.sub(r"\s+notes?$", "", selected["title"], flags=re.I).strip() or selected["title"]
        related = [item for item in notes if any(tag == f"Subject: {subject}" for tag in (item.get("tags") or []))] if any(tag.startswith("Subject:") for tag in tags) else [selected]
        if not related:
            related = [selected]

        def order(item: dict) -> tuple:
            item_tags = item.get("tags") or []
            unit = next((tag.split(":", 1)[1].strip() for tag in item_tags if tag.startswith("Unit:")), item["title"])
            match = re.search(r"\bUnit\s*(\d+)\b", unit, re.I)
            return (int(match.group(1)) if match else 999, unit.casefold(), item["title"].casefold())

        chapters = []
        for item in sorted(related, key=order):
            item_tags = item.get("tags") or []
            unit = next((tag.split(":", 1)[1].strip() for tag in item_tags if tag.startswith("Unit:")), item["title"])
            chapters.append({"unit": unit, "body": item.get("body", "")})
        pdf = make_notes_pdf(subject, department, chapters)
        filename = quote(f"{subject} - Topic-wise notes.pdf", safe="")
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Disposition", f"inline; filename*=UTF-8''{filename}")
        self.send_header("Content-Length", str(len(pdf)))
        self.send_header("Cache-Control", "private, no-store")
        self.end_headers()
        self.wfile.write(pdf)

    def do_POST(self):
        self.handle_mutation("POST")

    def do_PUT(self):
        self.handle_mutation("PUT")

    def do_DELETE(self):
        self.handle_mutation("DELETE")

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "").rstrip("/")
        if origin not in FRONTEND_ORIGINS:
            self.send_json(403, {"error": "That frontend origin is not allowed."})
            return
        self.send_response(204)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def handle_mutation(self, method: str):
        path = unquote(urlparse(self.path).path)
        try:
            self.require_same_origin()
            if method == "POST" and path == "/api/auth/signup":
                fields, _ = self.read_body()
                self.signup(fields)
                return
            if method == "POST" and path == "/api/auth/login":
                fields, _ = self.read_body()
                self.login(fields)
                return
            if method == "POST" and path == "/api/auth/demo":
                self.demo_login()
                return
            if method == "POST" and path == "/api/auth/logout":
                self.logout()
                return
            user = self.require_user()
            if method == "POST" and path == "/api/assistant":
                fields, _ = self.read_body()
                with database() as conn:
                    result = handle_assistant(validate_text(fields.get("message"), "Message", 1, 500), conn)
                self.send_json(200, result)
                return
            if method == "POST" and path == "/api/pulse/readings":
                fields, _ = self.read_body()
                self.record_reading(fields, user)
                return
            if method == "POST" and path in {"/api/updates", "/api/sharing", "/api/food", "/api/skills"}:
                fields, upload = self.read_body()
                self.create_content(path, fields, upload, user)
                return
            if method == "POST" and path == "/api/climate/checkins":
                fields, _ = self.read_body()
                note = str(fields.get("note", ""))[:500]
                with database() as conn:
                    conn.execute("INSERT INTO climate_checkins(id,user_id,note,created_at) VALUES(?,?,?,?)", (uuid.uuid4().hex, user["id"], note, now_iso()))
                self.send_json(201, {"ok": True, "message": "Check-in offer saved."})
                return
            parts = path.strip("/").split("/")
            if len(parts) == 4 and parts[:2] == ["api", "food"] and parts[3] == "claim":
                self.food_claim(parts[2], user, method)
                return
            if len(parts) == 4 and parts[:2] == ["api", "skills"] and parts[3] == "save":
                self.skill_save(parts[2], user, method)
                return
            if method == "POST" and len(parts) == 4 and parts[:2] == ["api", "sharing"] and parts[3] == "request":
                self.share_request(parts[2], user)
                return
            if method == "POST" and len(parts) == 4 and parts[:2] == ["api", "skills"] and parts[3] == "apply":
                self.skill_apply(parts[2], user)
                return
            raise ApiError(404, "That API route was not found.")
        except ApiError as error:
            self.api_error(error)
        except sqlite3.IntegrityError:
            self.send_json(409, {"error": "That action was already submitted or the record no longer exists."})
        except Exception:
            traceback.print_exc()
            self.send_json(500, {"error": "The server could not complete that request."})

    def signup(self, fields: dict):
        name = validate_text(fields.get("name"), "Name", 2, 80)
        email = validate_text(fields.get("email"), "Email", 5, 254).lower()
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", email):
            raise ApiError(400, "Enter a valid email address.")
        password = str(fields.get("password", ""))
        if len(password) < 10 or len(password) > 128:
            raise ApiError(400, "Password must be 10 to 128 characters long.")
        role = str(fields.get("role", "Student"))
        if role not in ALLOWED_ROLES:
            role = "Student"
        user = {"id": uuid.uuid4().hex, "name": name, "email": email, "role": role}
        try:
            with database() as conn:
                conn.execute("INSERT INTO users(id,name,email,role,password_hash,created_at) VALUES(?,?,?,?,?,?)", (user["id"], name, email, role, hash_password(password), now_iso()))
        except sqlite3.IntegrityError:
            raise ApiError(409, "An account with that email already exists. Sign in instead.")
        token, expiry = new_session(user["id"])
        self.send_json(201, {"user": user}, [("Set-Cookie", create_cookie(token, expiry))])

    def login(self, fields: dict):
        email = str(fields.get("email", "")).strip().lower()
        password = str(fields.get("password", ""))
        client_ip = self.client_address[0]
        current_time = monotonic()
        with AUTH_FAILURES_LOCK:
            attempts = [attempt for attempt in AUTH_FAILURES.get(client_ip, []) if current_time - attempt < 600]
            AUTH_FAILURES[client_ip] = attempts
            if len(attempts) >= 8:
                raise ApiError(429, "Too many sign-in attempts. Wait ten minutes and try again.")
        with database() as conn:
            row = conn.execute("SELECT * FROM users WHERE email=? COLLATE NOCASE", (email,)).fetchone()
        if not row or not verify_password(password, row["password_hash"]):
            with AUTH_FAILURES_LOCK:
                AUTH_FAILURES.setdefault(client_ip, []).append(current_time)
            raise ApiError(401, "Email or password is incorrect.")
        with AUTH_FAILURES_LOCK:
            AUTH_FAILURES.pop(client_ip, None)
        user = public_user(row)
        token, expiry = new_session(user["id"])
        self.send_json(200, {"user": user}, [("Set-Cookie", create_cookie(token, expiry))])

    def demo_login(self):
        with database() as conn:
            row = conn.execute("SELECT * FROM users WHERE email=? COLLATE NOCASE", ("demo@campora.local",)).fetchone()
            if row is None:
                user_id = uuid.uuid4().hex
                password_hash = hash_password(secrets.token_urlsafe(24))
                conn.execute("INSERT INTO users(id,name,email,role,password_hash,created_at) VALUES(?,?,?,?,?,?)", (user_id, "Alex Rivera", "demo@campora.local", "Student", password_hash, now_iso()))
                row = conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        user = public_user(row)
        token, expiry = new_session(user["id"])
        self.send_json(200, {"user": user}, [("Set-Cookie", create_cookie(token, expiry))])

    def logout(self):
        if int(self.headers.get("Content-Length", "0") or "0"):
            self.read_body()
        cookie = http.cookies.SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
        except http.cookies.CookieError:
            cookie = http.cookies.SimpleCookie()
        morsel = cookie.get(COOKIE_NAME)
        if morsel:
            digest = hashlib.sha256(morsel.value.encode("ascii", "ignore")).hexdigest()
            with database() as conn:
                conn.execute("DELETE FROM sessions WHERE token_hash=?", (digest,))
        self.send_json(200, {"ok": True}, [("Set-Cookie", clear_cookie())])

    def create_content(self, path: str, fields: dict, upload: tuple[str, bytes, str] | None, user: dict):
        title = validate_text(fields.get("title"), "Title", 3, 120)
        body = validate_text(fields.get("body"), "Details", 3, 1200)
        quantity = str(fields.get("quantity", "Shared with campus")).strip()[:100] or "Shared with campus"
        location = str(fields.get("location", "Campus community")).strip()[:180] or "Campus community"
        resource_url = normalize_public_url(str(fields.get("link", "")).strip())
        file_id = upload_file(user["id"], *upload) if upload else ""
        record_id = uuid.uuid4().hex
        timestamp = now_iso()
        display = "Just now"
        if path == "/api/updates":
            category = str(fields.get("category", "Announcement"))[:40] or "Announcement"
            if category not in {"Announcement", "Event", "Notice", "Opportunity"}:
                category = "Announcement"
            with database() as conn:
                conn.execute("INSERT INTO updates(id,category,title,body,author,display_time,icon,tone,label,resource_url,file_id,poster_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", (record_id, category, title, body, user["name"], display, "megaphone", "green", "Read update", resource_url, file_id or None, user["id"], timestamp))
            self.send_json(201, {"id": record_id, "view": "updates"})
        elif path == "/api/sharing":
            kind = str(fields.get("category", "Study notes"))
            if kind not in {"Study notes", "Textbooks", "Supplies", "Equipment"}:
                kind = "Study notes"
            department = str(fields.get("department", "")).strip()[:80]
            subject = str(fields.get("subject", "")).strip()[:100]
            unit = str(fields.get("unit", "")).strip()[:100]
            tags = []
            if department:
                tags.append(f"Department: {department}")
            if subject:
                tags.append(f"Subject: {subject}")
            if unit:
                tags.append(f"Unit: {unit}")
            if not tags:
                tags = ["Campus share", "Free"]
            with database() as conn:
                conn.execute("INSERT INTO sharing_items(id,kind,title,owner,body,location,display_time,tags_json,icon,tone,quantity,resource_url,file_id,poster_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (record_id, kind, title, f"{user['name']} · {user['role']}", body, location, "Shared just now", json.dumps(tags), "bookOpen", "green", quantity, resource_url, file_id or None, user["id"], timestamp))
            self.send_json(201, {"id": record_id, "view": "sharing"})
        elif path == "/api/food":
            food_type = str(fields.get("category", "Other"))[:40] or "Other"
            with database() as conn:
                conn.execute("INSERT INTO food_listings(id,title,organization,body,quantity,pickup_time,location,emoji,tag,resource_url,file_id,poster_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", (record_id, title, user["name"], body, quantity, "Pickup details to confirm", location, "🥬", food_type, resource_url, file_id or None, user["id"], timestamp))
            self.send_json(201, {"id": record_id, "view": "food"})
        else:
            category = str(fields.get("category", "Mentors"))
            if category not in {"Free courses", "Mentors", "Scholarships", "Jobs"}:
                category = "Mentors"
            with database() as conn:
                conn.execute("INSERT INTO opportunities(id,category,title,organization,body,tags_json,deadline,icon,tone,action,resource_url,file_id,poster_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (record_id, category, title, user["name"], body, json.dumps(["Campus shared", "Details inside"]), "Open now", "sparkles", "green", "Ask for details", resource_url, file_id or None, user["id"], timestamp))
            self.send_json(201, {"id": record_id, "view": "skills"})

    def record_reading(self, fields: dict, user: dict):
        metric = str(fields.get("metric", ""))
        units = {"energy": "kWh", "water_saved": "L", "waste_diverted": "%", "reusables": "items", "food_rescued": "kg"}
        if metric not in units:
            raise ApiError(400, "Choose a valid campus resource metric.")
        try:
            value = float(fields.get("value"))
        except (TypeError, ValueError):
            raise ApiError(400, "Enter a numeric reading.")
        if not 0 <= value <= 1_000_000_000:
            raise ApiError(400, "Reading must be a non-negative number.")
        if metric == "waste_diverted" and value > 100:
            raise ApiError(400, "Waste diverted must be between 0 and 100 percent.")
        label = str(fields.get("label", "")).strip()[:30]
        if not label:
            label = now_utc().strftime("%a")
        value = round(value, 3)
        unit = units[metric]
        display = f"{value:,.3f}".rstrip("0").rstrip(".")
        timestamp = now_iso()
        with database() as conn:
            conn.execute("INSERT INTO resource_readings(metric,label,value,unit,source,recorded_at) VALUES(?,?,?,?,?,?)", (metric, label, value, unit, f"Reported by {user['name']}", timestamp))
            conn.execute("INSERT INTO resource_metrics(metric,value,unit,display_value,source,is_sample,updated_at) VALUES(?,?,?,?,?,0,?) ON CONFLICT(metric) DO UPDATE SET value=excluded.value,unit=excluded.unit,display_value=excluded.display_value,source=excluded.source,is_sample=0,updated_at=excluded.updated_at", (metric, value, unit, display, f"Reported by {user['name']}", timestamp))
        self.send_json(201, {"ok": True, "message": "Resource reading saved.", "metric": metric, "value": value, "unit": unit})

    def food_claim(self, listing_id: str, user: dict, method: str):
        if method == "POST" and int(self.headers.get("Content-Length", "0") or "0"):
            self.read_body()
        with database() as conn:
            exists = conn.execute("SELECT 1 FROM food_listings WHERE id=?", (listing_id,)).fetchone()
            if not exists:
                raise ApiError(404, "That food listing is no longer available.")
            if method == "POST":
                conn.execute("INSERT OR IGNORE INTO food_claims(listing_id,user_id,created_at) VALUES(?,?,?)", (listing_id, user["id"], now_iso()))
                claimed = True
            elif method == "DELETE":
                conn.execute("DELETE FROM food_claims WHERE listing_id=? AND user_id=?", (listing_id, user["id"]))
                claimed = False
            else:
                raise ApiError(405, "Method not allowed.")
        self.send_json(200, {"claimed": claimed})

    def skill_save(self, opportunity_id: str, user: dict, method: str):
        if method == "PUT" and int(self.headers.get("Content-Length", "0") or "0"):
            self.read_body()
        with database() as conn:
            exists = conn.execute("SELECT 1 FROM opportunities WHERE id=?", (opportunity_id,)).fetchone()
            if not exists:
                raise ApiError(404, "That opportunity is no longer available.")
            if method == "PUT":
                conn.execute("INSERT OR IGNORE INTO saved_opportunities(opportunity_id,user_id,created_at) VALUES(?,?,?)", (opportunity_id, user["id"], now_iso()))
                saved = True
            elif method == "DELETE":
                conn.execute("DELETE FROM saved_opportunities WHERE opportunity_id=? AND user_id=?", (opportunity_id, user["id"]))
                saved = False
            else:
                raise ApiError(405, "Method not allowed.")
        self.send_json(200, {"saved": saved})

    def share_request(self, item_id: str, user: dict):
        fields, _ = self.read_body()
        message = str(fields.get("message", "")).strip()[:500]
        with database() as conn:
            exists = conn.execute("SELECT 1 FROM sharing_items WHERE id=?", (item_id,)).fetchone()
            if not exists:
                raise ApiError(404, "That shared resource is no longer available.")
            conn.execute("INSERT OR IGNORE INTO share_requests(id,item_id,requester_id,message,created_at) VALUES(?,?,?,?,?)", (uuid.uuid4().hex, item_id, user["id"], message, now_iso()))
        self.send_json(201, {"ok": True, "message": "Request sent to the resource owner."})

    def skill_apply(self, opportunity_id: str, user: dict):
        if int(self.headers.get("Content-Length", "0") or "0"):
            self.read_body()
        with database() as conn:
            exists = conn.execute("SELECT 1 FROM opportunities WHERE id=?", (opportunity_id,)).fetchone()
            if not exists:
                raise ApiError(404, "That opportunity is no longer available.")
            conn.execute("INSERT OR IGNORE INTO opportunity_applications(id,opportunity_id,applicant_id,created_at) VALUES(?,?,?,?)", (uuid.uuid4().hex, opportunity_id, user["id"], now_iso()))
        self.send_json(201, {"ok": True, "message": "Your interest has been recorded."})


def main():
    initialize_database()
    server = ThreadingHTTPServer((HOST, PORT), CamporaHandler)
    server.daemon_threads = True
    print(f"Campora is running at http://{HOST}:{PORT}")
    print(f"Database: {DB_PATH}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping Campora.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
