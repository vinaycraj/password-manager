"""
server.py - Standalone Django Backend on port 5000
"""

import os
import sys
import json
from django.conf import settings
from django.core.wsgi import get_wsgi_application
from django.http import JsonResponse, HttpResponseNotAllowed
from django.views.decorators.csrf import csrf_exempt
from django.urls import path

from passwordManager import PasswordManager, VaultLockedError

if not settings.configured:
    settings.configure(
        DEBUG=os.environ.get("DJANGO_DEBUG", "false").lower() == "true",
        SECRET_KEY=os.environ.get("DJANGO_SECRET_KEY", "dev-only-change-me"),
        ROOT_URLCONF=__name__,
        ALLOWED_HOSTS=["*"],
        MIDDLEWARE=[
            "corsheaders.middleware.CorsMiddleware",
            "django.middleware.common.CommonMiddleware",
        ],
        INSTALLED_APPS=[
            "corsheaders",
        ],
        CORS_ALLOW_ALL_ORIGINS=True,
    )

pm = PasswordManager(data_dir="vault_data")


def cred_to_json(cred):
    return {
        "site": cred.site,
        "username": cred.username,
        "password": cred.password,
        "notes": cred.notes,
        "created_at": cred.created_at,
        "updated_at": cred.updated_at,
    }


def parse_json(request):
    try:
        return json.loads(request.body.decode("utf-8")) if request.body else {}
    except (ValueError, UnicodeDecodeError):
        return {}


def api_status(request):
    if request.method != "GET":
        return HttpResponseNotAllowed(["GET"])
    return JsonResponse({"vault_exists": pm.vault_exists(), "unlocked": pm.is_unlocked})


@csrf_exempt
def api_unlock(request):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])

    data = parse_json(request)
    master_password = data.get("master_password", "")
    if not master_password:
        return JsonResponse({"error": "Master password is required."}, status=400)

    if not pm.vault_exists():
        pm.create_vault(master_password)
        return JsonResponse({"ok": True, "created": True})

    try:
        pm.unlock(master_password)
        return JsonResponse({"ok": True, "created": False})
    except ValueError as e:
        return JsonResponse({"error": str(e)}, status=401)


@csrf_exempt
def api_lock(request):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])
    pm.lock()
    return JsonResponse({"ok": True})


@csrf_exempt
def api_credentials(request):
    try:
        if request.method == "GET":
            creds = pm.list_credentials()
            return JsonResponse([cred_to_json(c) for c in creds], safe=False)

        elif request.method == "POST":
            data = parse_json(request)
            site = (data.get("site") or "").strip()
            username = (data.get("username") or "").strip()
            password = data.get("password") or ""
            notes = data.get("notes") or ""

            if not site or not username or not password:
                return JsonResponse({"error": "site, username, and password are required."}, status=400)

            try:
                pm.add_credential(site, username, password, notes)
            except ValueError as e:
                return JsonResponse({"error": str(e)}, status=409)

            return JsonResponse(cred_to_json(pm.get_credential(site)), status=201)

        return HttpResponseNotAllowed(["GET", "POST"])

    except VaultLockedError as e:
        return JsonResponse({"error": str(e)}, status=423)


@csrf_exempt
def api_credential_detail(request, site):
    try:
        if request.method == "PUT":
            data = parse_json(request)
            try:
                pm.update_credential(
                    site,
                    username=data.get("username"),
                    password=data.get("password"),
                    notes=data.get("notes"),
                )
            except KeyError as e:
                return JsonResponse({"error": str(e)}, status=404)

            return JsonResponse(cred_to_json(pm.get_credential(site)))

        elif request.method == "DELETE":
            try:
                pm.delete_credential(site)
            except KeyError as e:
                return JsonResponse({"error": str(e)}, status=404)
            return JsonResponse({"ok": True})

        return HttpResponseNotAllowed(["PUT", "DELETE"])

    except VaultLockedError as e:
        return JsonResponse({"error": str(e)}, status=423)


@csrf_exempt
def api_generate_password(request):
    if request.method != "POST":
        return HttpResponseNotAllowed(["POST"])

    data = parse_json(request)
    try:
        length = int(data.get("length", 16))
    except (TypeError, ValueError):
        length = 16
    symbols = bool(data.get("symbols", True))
    password = PasswordManager.generate_password(length=length, use_symbols=symbols)
    return JsonResponse({"password": password})


urlpatterns = [
    path("api/status", api_status),
    path("api/unlock", api_unlock),
    path("api/lock", api_lock),
    path("api/credentials", api_credentials),
    path("api/credentials/<path:site>", api_credential_detail),
    path("api/generate-password", api_generate_password),
]

application = get_wsgi_application()

if __name__ == "__main__":
    from django.core.management import execute_from_command_line
    execute_from_command_line([sys.argv[0], "runserver", "5000", "--noreload"])