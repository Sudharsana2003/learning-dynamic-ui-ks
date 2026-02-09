#!/bin/sh

# ================================================
# KadhaiShorts Backend Deployment Script
# ================================================

# Setup virtual environment (only if doesn't exist)
[ -d "antenv" ] || python3 -m venv antenv
. antenv/bin/activate

# Install dependencies
pip install --upgrade pip
pip install --upgrade --no-cache-dir pip setuptools wheel
pip install --force-reinstall --no-cache-dir setuptools wheel
pip install -r requirements.txt

# Set environment (defaults to production, override with DJANGO_ENVIRONMENT env var)
export DJANGO_ENVIRONMENT=${DJANGO_ENVIRONMENT:-production}
export DJANGO_SETTINGS_MODULE=core.auto_settings

# Run critical Django setup (fast operations only)
python manage.py migrate --noinput
python manage.py collectstatic --noinput
python manage.py init_cms_roles

# Calculate optimal Gunicorn workers: (2 x cores) + 1
CPU_CORES=$(nproc 2>/dev/null || echo 2)
WORKERS=$(expr 2 \* "$CPU_CORES" + 1)

# Start Gunicorn with optimized settings
exec gunicorn core.wsgi:application \
    --bind=0.0.0.0:8000 \
    --workers=$WORKERS \
    --worker-class=sync \
    --worker-tmp-dir=/dev/shm \
    --threads=2 \
    --timeout=600 \
    --keep-alive=5 \
    --max-requests=1000 \
    --max-requests-jitter=50 \
    --access-logfile=- \
    --error-logfile=- \
    --log-level=info \
    --preload
