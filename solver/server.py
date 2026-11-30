from __future__ import annotations

import json
import os
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

try:
    from .cp_sat_solver import _ortools_import_error, cp_model, solve_problem
except ImportError:
    from cp_sat_solver import _ortools_import_error, cp_model, solve_problem


HOST = os.environ.get("SOLVER_HOST", "127.0.0.1")
PORT = int(os.environ.get("SOLVER_PORT", "8010"))
ALLOWED_ORIGINS = {
    "http://localhost:3000",
    "http://127.0.0.1:3000",
}
JOBS: dict[str, dict[str, Any]] = {}
JOBS_LOCK = threading.Lock()


def run_job(job_id: str, payload: dict[str, Any]) -> None:
    def update(phase: str, message: str) -> None:
        with JOBS_LOCK:
            job = JOBS.get(job_id)
            if job:
                job.update({"phase": phase, "message": message})

    try:
        result = solve_problem(payload, update)
        with JOBS_LOCK:
            if job_id in JOBS:
                JOBS[job_id].update({
                    "phase": "DONE",
                    "status": "completed",
                    "message": "Đã hoàn tất CP-SAT.",
                    "result": result,
                })
    except Exception as error:  # returned to the local UI as a diagnosable service error
        with JOBS_LOCK:
            if job_id in JOBS:
                JOBS[job_id].update({
                    "phase": "ERROR",
                    "status": "failed",
                    "message": str(error),
                })


class SolverHandler(BaseHTTPRequestHandler):
    server_version = "TimetableCpSat/1.0"

    def log_message(self, format: str, *args: Any) -> None:
        print(f"[{self.log_date_time_string()}] {format % args}")

    def _send_json(self, status: int, value: dict[str, Any]) -> None:
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        origin = self.headers.get("Origin", "")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        origin = self.headers.get("Origin", "")
        self.send_response(204)
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Vary", "Origin")
        self.end_headers()

    def do_GET(self) -> None:
        if self.path == "/health":
            self._send_json(200, {
                "ok": cp_model is not None,
                "solver": "OR-Tools CP-SAT" if cp_model is not None else "unavailable",
                "error": _ortools_import_error if cp_model is None else None,
            })
            return
        if self.path.startswith("/jobs/"):
            job_id = self.path.rsplit("/", 1)[-1]
            with JOBS_LOCK:
                job = JOBS.get(job_id)
                if job:
                    response = dict(job)
                else:
                    response = None
            if response is None:
                self._send_json(404, {"error": "Không tìm thấy lượt xếp lịch."})
            else:
                self._send_json(200, response)
            return
        self._send_json(404, {"error": "Endpoint không tồn tại."})

    def do_POST(self) -> None:
        if self.path != "/solve":
            self._send_json(404, {"error": "Endpoint không tồn tại."})
            return
        if cp_model is None:
            self._send_json(503, {
                "error": "Chưa cài OR-Tools cho Python. Chạy: python -m pip install -r solver/requirements.txt",
                "details": _ortools_import_error,
            })
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 20_000_000:
                raise ValueError("Kích thước dữ liệu gửi lên không hợp lệ.")
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(payload, dict) or not isinstance(payload.get("database"), dict):
                raise ValueError("Dữ liệu cơ sở dữ liệu gửi lên không hợp lệ.")
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError) as error:
            self._send_json(400, {"error": str(error)})
            return

        job_id = uuid.uuid4().hex
        with JOBS_LOCK:
            JOBS[job_id] = {
                "job_id": job_id,
                "phase": "PRECHECK",
                "status": "running",
                "message": "Đang kiểm tra dữ liệu và dựng mô hình ràng buộc.",
                "result": None,
            }
        thread = threading.Thread(target=run_job, args=(job_id, payload), daemon=True)
        thread.start()
        self._send_json(202, {"job_id": job_id})


if __name__ == "__main__":
    print(f"Timetable CP-SAT service listening on http://{HOST}:{PORT}")
    if cp_model is None:
        print(f"OR-Tools unavailable: {_ortools_import_error}")
    ThreadingHTTPServer((HOST, PORT), SolverHandler).serve_forever()
