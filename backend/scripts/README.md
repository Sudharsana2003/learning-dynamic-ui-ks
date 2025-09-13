# Security and Utility Scripts

This directory contains standalone scripts for maintaining and securing your Cloudflare Stream integration.

## Security Scripts

### `invalidate_old_keys.py`
**Purpose**: Security maintenance tool for Cloudflare Stream signing keys

**Security Benefits**:
- Reduces attack surface by removing unused signing keys
- Prevents unauthorized access from old/leaked keys  
- Maintains clean key inventory for security auditing
- Ensures only current, known keys are active

**Usage**:
```bash
cd backend
python scripts/invalidate_old_keys.py
```

**What it does**:
1. Verifies your current active key is working
2. Lists all signing keys in your Cloudflare account
3. Identifies keys that are safe to remove (all except your current key)
4. Prompts for confirmation before removing old keys
5. Preserves your active key while invalidating security risks

**When to use**:
- After key rotation or regeneration
- During security audits
- When multiple keys exist from testing/development
- As part of security maintenance routine

## Prerequisites

All scripts require:
- Django environment properly configured
- Cloudflare credentials set in environment variables:
  - `CLOUDFLARE_ACCOUNT_ID`
  - `CLOUDFLARE_API_TOKEN`
  - `CLOUDFLARE_SIGNING_KEY_ID` (for your current active key)

## Safety Features

- **Active Key Protection**: Scripts never remove your currently configured active key
- **Confirmation Required**: All destructive operations require explicit user confirmation
- **Security Validation**: Verifies your active key works before proceeding
- **Error Handling**: Comprehensive error handling and rollback protection

## Security Best Practices

1. **Regular Audits**: Run `invalidate_old_keys.py` periodically to maintain clean key inventory
2. **Key Rotation**: After rotating keys, use this script to remove old ones
3. **Access Review**: Monitor which keys exist and ensure only necessary ones remain active
4. **Documentation**: Keep track of when and why keys were created/removed

## Logging

All scripts log their operations for security auditing purposes. Check logs for:
- Key creation/deletion operations
- Security warnings
- API interaction details