# Encrypted Password Manager

A local password manager with an encrypted vault, a Django API backend, a React frontend, and a command-line interface. Credentials are stored locally in an encrypted vault file rather than in a cloud database.

## Screenshot

![Encrypted Password Manager vault screen with demo entries and masked passwords](docs/screenshot.svg)

_Demo data shown; passwords are masked._

## Features

- Create and unlock a local vault with a master password
- Add, view, search, update and delete credentials (site, username/email, password and notes)
- Generate strong random passwords
- Lock the vault when finished
- Web UI built with React, Vite and Tailwind CSS
- CLI for terminal-based vault access

## Tech stack

- **Backend:** Python, Django, django-cors-headers
- **Encryption:** `cryptography` (Fernet), PBKDF2-HMAC-SHA256 key derivation with 480,000 iterations and a random salt
- **Frontend:** React, Vite, Tailwind CSS, Lucide icons
- **Storage:** Local encrypted vault (`vault_data/vault.enc`) with a separate salt file, both excluded from Git

## Project structure

```text
.
├── main.py              # Command-line interface
├── server.py            # Standalone Django API server (port 5000)
├── passwordManager.py   # Vault and credential operations
├── cryptoUtils.py       # Key derivation and encryption
├── credentials.py       # Credential model
├── requirements.txt
└── frontend/            # React + Vite web UI
```

## Run locally

### Backend

```bash
pip install -r requirements.txt
python server.py
```

The API runs at `http://localhost:5000/api`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### CLI

```bash
python main.py
```

On first run you will be asked to create a master password. Keep it safe: without it, the encrypted vault cannot be recovered.

## Security notes

- Vault data is stored locally and is ignored by Git (`vault_data/` is in `.gitignore`). Never commit `vault.enc`, `salt.bin`, or real credentials.
- Set a real `DJANGO_SECRET_KEY` environment variable before any deployment, and keep `DJANGO_DEBUG` off outside local development.
- This is a learning/portfolio project. Review the design carefully before using it for highly sensitive real-world passwords.

## Author

Built by [Vinay C](https://github.com/vinaycraj).
