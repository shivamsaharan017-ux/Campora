# Campora — Mac setup and Git repository guide

This guide takes the downloadable Campora folder from a new MacBook to a working local preview and then to a GitHub repository.

## What is included

- `index.html`, `styles.css`, `app.js`: responsive browser app and dashboards.
- `server.py`: Python API, authentication, SQLite setup, shared campus content, uploads, and note PDF route.
- `frontend_server.py`: serves the web app and points it at the API.
- `run_local.py`: starts the frontend and backend together.
- `Dockerfile`, `compose.yaml`: optional Docker run setup.
- `README.md`: project details, features, API, and configuration.

The ZIP intentionally does not include `data/`, account/session records, uploaded files, Python caches, or a Git history. Campora creates a fresh `data/campora.sqlite3` on first launch. The `.gitignore` excludes user data and `.env` files from Git.

## 1. Download and unpack on the new Mac

1. Download `Campora-project.zip` from the chat to Downloads.
2. Double-click the ZIP in Finder. It creates a `Campora` folder.
3. Open Terminal and go to that folder (adjust the path if you saved it elsewhere):

```sh
cd ~/Downloads/Campora
```

Check that Python is version 3.10 or newer:

```sh
python3 --version
```

The app uses the Python standard library, so no `pip install` is required. If Git is not available yet, run `git --version`; macOS will offer to install Apple's command-line developer tools.

CoolBlock's weather forecast needs internet access on the machine running the backend. Enter a city or a more specific location such as `Pune, Maharashtra, India`; no browser location permission is needed. Weather data is supplied by Open-Meteo and attributed in the dashboard. Its free API is for non-commercial use.

## 2. Run the project locally

```sh
python3 run_local.py
```

Open the frontend preview at <http://127.0.0.1:5173>. The frontend sends API requests to <http://127.0.0.1:8000>. Keep the Terminal window running while you use the app. Press `Control-C` to stop both services.

Optional Docker run (requires Docker Desktop):

```sh
docker compose up --build
```

Stop it with `Control-C`; to stop and remove the containers later, run `docker compose down`. The named Docker volume keeps app data on that machine.

## 3. Create a GitHub repository from this folder

First, create a **new empty repository** on GitHub. Do not initialize it with a README, license, or `.gitignore`, because those files are already in this project.

In Terminal, from inside the `Campora` folder:

```sh
git init -b main
git status --short
git add .
git status --short
git commit -m "Initial Campora project"
```

Review the second status output before committing. `data/`, `.env`, `__pycache__/`, and `.pyc` files should not be staged.

Connect the local repository to the empty GitHub repository (replace the placeholders with your GitHub username and repository name):

```sh
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

GitHub may open a browser login/authorization page. Complete that sign-in yourself if prompted.

### If you want to use GitHub Desktop

1. In GitHub Desktop, choose **File → Add Local Repository** and select the `Campora` folder.
2. If it says the folder is not a repository, choose **Create a Repository** and use `main` as the branch.
3. Review the changed files, commit them, then choose **Publish repository**.
4. Keep the repository private or public according to your preference.

## 4. Publish later changes

After editing the project, open Terminal in the `Campora` folder and run:

```sh
git status --short
git add .
git status --short
git commit -m "Describe the change"
git push
```

Review staged files before committing. Do not add the SQLite database, uploaded campus files, real passwords, API keys, or `.env` files to a public repository. `.gitignore` is set up to leave local `data/` and `.env` out of commits.

## Flow diagram

```mermaid
flowchart TD
    A[Download Campora ZIP] --> B[Unzip Campora folder on the new Mac]
    B --> C[Check Python 3.10+ and Git]
    C --> D[Run python3 run_local.py]
    D --> E[Browser app at localhost:5173]
    E --> F[Python API at localhost:8000]
    F --> G[(SQLite database and uploads on this Mac)]
    F -->|Location search and forecast| I[Open-Meteo weather API]
    B --> H[Create an empty GitHub repository]
    B --> I[git init, add, and commit]
    I --> J[Connect origin and push main]
    H --> J
    J --> K[Edit files, commit, and push future updates]
```

## App request flow

```mermaid
flowchart LR
    A[User in browser] --> B[Frontend: HTML, CSS, JavaScript]
    B -->|HTTP API requests| C[Python backend]
    C --> D[(SQLite database)]
    C --> E[Local uploads folder]
    C -->|JSON response| B
    B --> A
```

The current assistant uses local campus search and command routing. This project does not contain a hosted generative AI key or service configuration.
