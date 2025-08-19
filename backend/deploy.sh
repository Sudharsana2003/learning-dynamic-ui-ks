#!/bin/sh

# ----------------------
# Step 1: Setup Venv
# ----------------------
([ -d "antenv" ] || python3 -m venv antenv)
source antenv/bin/activate

# ----------------------
# Step 2: Install Deps
# ----------------------
pip install --upgrade pip
pip install -r requirements.txt

# ----------------------
# Step 3: Django Setup
# ----------------------
# Set production environment
export DJANGO_ENVIRONMENT=production
export DJANGO_SETTINGS_MODULE=core.auto_settings

python manage.py collectstatic --noinput
python manage.py migrate

# ----------------------
# Step 4: Calculate Gunicorn Workers
# ----------------------
# Detect number of CPU cores
CPU_CORES=$(nproc)
# Apply Gunicorn rule: (2 x cores) + 1
WORKERS=$(expr 2 \* "$CPU_CORES" + 1)

echo "Detected $CPU_CORES CPU cores. Starting Gunicorn with $WORKERS workers."

# ----------------------
# Step 5: Run Gunicorn
# ----------------------
gunicorn core.wsgi:application \
    --bind=0.0.0.0:8000 \
    --workers=$WORKERS \
    --timeout=600 \
    --access-logfile=-
