/**
 * CMS Form Validation Module
 *
 * Provides client-side validation matching server-side serializer patterns.
 * Features:
 * - Real-time inline validation
 * - Field-level error display
 * - Server error integration
 * - Consistent error styling
 */

(function() {
    'use strict';

    // Validation rules matching API serializer patterns
    const validators = {
        required: (value, fieldName) => {
            if (value === null || value === undefined || String(value).trim() === '') {
                return `${fieldName} is required.`;
            }
            return null;
        },

        email: (value, fieldName) => {
            if (!value) return null; // Let required handle empty
            // RFC 5322 compliant email regex
            const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
            if (!emailRegex.test(value)) {
                return `Enter a valid email address.`;
            }
            return null;
        },

        phone: (value, fieldName) => {
            if (!value) return null;
            // International phone format: optional + followed by 7-15 digits
            const phoneRegex = /^\+?[1-9]\d{6,14}$/;
            const cleaned = value.replace(/[\s\-\(\)]/g, '');
            if (!phoneRegex.test(cleaned)) {
                return `Enter a valid phone number (7-15 digits, optional + prefix).`;
            }
            return null;
        },

        minLength: (min) => (value, fieldName) => {
            if (!value) return null;
            if (String(value).length < min) {
                return `${fieldName} must be at least ${min} characters.`;
            }
            return null;
        },

        maxLength: (max) => (value, fieldName) => {
            if (!value) return null;
            if (String(value).length > max) {
                return `${fieldName} must be no more than ${max} characters.`;
            }
            return null;
        },

        pattern: (regex, message) => (value, fieldName) => {
            if (!value) return null;
            if (!regex.test(value)) {
                return message || `${fieldName} format is invalid.`;
            }
            return null;
        },

        minValue: (min) => (value, fieldName) => {
            if (value === '' || value === null || value === undefined) return null;
            const num = Number(value);
            if (isNaN(num) || num < min) {
                return `${fieldName} must be at least ${min}.`;
            }
            return null;
        },

        maxValue: (max) => (value, fieldName) => {
            if (value === '' || value === null || value === undefined) return null;
            const num = Number(value);
            if (isNaN(num) || num > max) {
                return `${fieldName} must be no more than ${max}.`;
            }
            return null;
        },

        url: (value, fieldName) => {
            if (!value) return null;
            try {
                new URL(value);
                return null;
            } catch {
                return `Enter a valid URL.`;
            }
        },

        languageCode: (value, fieldName) => {
            if (!value) return null;
            const codeRegex = /^[a-z]{2,5}$/;
            if (!codeRegex.test(value.toLowerCase())) {
                return `${fieldName} must be a valid ISO 639 language code (2-5 lowercase letters).`;
            }
            return null;
        },

        semver: (value, fieldName) => {
            if (!value) return null;
            const semverRegex = /^\d+\.\d+\.\d+$/;
            if (!semverRegex.test(value)) {
                return `${fieldName} must be in format X.Y.Z (e.g., 1.0.0).`;
            }
            return null;
        },

        password: (value, fieldName) => {
            if (!value) return null;
            if (value.length < 8) {
                return `${fieldName} must be at least 8 characters.`;
            }
            return null;
        },

        passwordStrength: (value, fieldName) => {
            if (!value) return null;
            const errors = [];
            if (value.length < 8) errors.push('at least 8 characters');
            if (!/[A-Z]/.test(value)) errors.push('one uppercase letter');
            if (!/[a-z]/.test(value)) errors.push('one lowercase letter');
            if (!/[0-9]/.test(value)) errors.push('one number');

            if (errors.length > 0) {
                return `${fieldName} must contain ${errors.join(', ')}.`;
            }
            return null;
        },

        match: (otherFieldId, otherFieldName) => (value, fieldName) => {
            if (!value) return null;
            const otherField = document.getElementById(otherFieldId);
            if (otherField && value !== otherField.value) {
                return `${fieldName} must match ${otherFieldName}.`;
            }
            return null;
        },

        json: (value, fieldName) => {
            if (!value) return null;
            try {
                JSON.parse(value);
                return null;
            } catch {
                return `${fieldName} must be valid JSON.`;
            }
        }
    };

    /**
     * FormValidator class for managing form validation
     */
    class FormValidator {
        constructor(form, options = {}) {
            this.form = typeof form === 'string' ? document.querySelector(form) : form;
            if (!this.form) {
                console.warn('FormValidator: Form not found');
                return;
            }

            this.options = {
                validateOnBlur: true,
                validateOnInput: false,
                showSuccessState: false,
                scrollToFirstError: true,
                ...options
            };

            this.fieldRules = new Map();
            this.init();
        }

        init() {
            // Auto-detect validation rules from HTML attributes
            this.form.querySelectorAll('input, textarea, select').forEach(field => {
                this.autoDetectRules(field);
            });

            // Bind events
            if (this.options.validateOnBlur) {
                this.form.addEventListener('focusout', (e) => this.handleBlur(e));
            }

            if (this.options.validateOnInput) {
                this.form.addEventListener('input', (e) => this.handleInput(e));
            }

            // Validate on submit
            this.form.addEventListener('submit', (e) => this.handleSubmit(e));
        }

        autoDetectRules(field) {
            const rules = [];
            const fieldName = this.getFieldLabel(field);

            // Required
            if (field.hasAttribute('required')) {
                rules.push({ validator: validators.required, fieldName });
            }

            // Email type
            if (field.type === 'email') {
                rules.push({ validator: validators.email, fieldName });
            }

            // Tel type
            if (field.type === 'tel') {
                rules.push({ validator: validators.phone, fieldName });
            }

            // URL type
            if (field.type === 'url') {
                rules.push({ validator: validators.url, fieldName });
            }

            // Min/Max length
            if (field.minLength > 0) {
                rules.push({ validator: validators.minLength(field.minLength), fieldName });
            }
            if (field.maxLength > 0 && field.maxLength < 524288) {
                rules.push({ validator: validators.maxLength(field.maxLength), fieldName });
            }

            // Min/Max value for numbers
            if (field.type === 'number') {
                if (field.min !== '') {
                    rules.push({ validator: validators.minValue(Number(field.min)), fieldName });
                }
                if (field.max !== '') {
                    rules.push({ validator: validators.maxValue(Number(field.max)), fieldName });
                }
            }

            // Pattern
            if (field.pattern) {
                const patternMsg = field.dataset.patternMessage || `${fieldName} format is invalid.`;
                rules.push({ validator: validators.pattern(new RegExp(field.pattern), patternMsg), fieldName });
            }

            // Custom validators from data attributes
            if (field.dataset.validateEmail !== undefined) {
                rules.push({ validator: validators.email, fieldName });
            }
            if (field.dataset.validatePhone !== undefined) {
                rules.push({ validator: validators.phone, fieldName });
            }
            if (field.dataset.validateUrl !== undefined) {
                rules.push({ validator: validators.url, fieldName });
            }
            if (field.dataset.validateLanguageCode !== undefined) {
                rules.push({ validator: validators.languageCode, fieldName });
            }
            if (field.dataset.validateSemver !== undefined) {
                rules.push({ validator: validators.semver, fieldName });
            }
            if (field.dataset.validatePassword !== undefined) {
                rules.push({ validator: validators.password, fieldName });
            }
            if (field.dataset.validatePasswordStrength !== undefined) {
                rules.push({ validator: validators.passwordStrength, fieldName });
            }
            if (field.dataset.validateJson !== undefined) {
                rules.push({ validator: validators.json, fieldName });
            }
            if (field.dataset.validateMatch) {
                const matchId = field.dataset.validateMatch;
                const matchName = field.dataset.validateMatchName || 'the other field';
                rules.push({ validator: validators.match(matchId, matchName), fieldName });
            }

            if (rules.length > 0) {
                this.fieldRules.set(field.name || field.id, rules);
            }
        }

        getFieldLabel(field) {
            // Try to get label text
            const label = this.form.querySelector(`label[for="${field.id}"]`);
            if (label) {
                // Remove asterisk and "Required" badge text
                return label.textContent.replace(/\s*\*\s*$/, '').replace(/Required/g, '').trim();
            }
            // Fall back to name or placeholder
            return field.placeholder || field.name || 'This field';
        }

        addRule(fieldName, validator, label = null) {
            if (!this.fieldRules.has(fieldName)) {
                this.fieldRules.set(fieldName, []);
            }
            this.fieldRules.get(fieldName).push({
                validator,
                fieldName: label || fieldName
            });
            return this;
        }

        validateField(field) {
            const fieldKey = field.name || field.id;
            const rules = this.fieldRules.get(fieldKey);

            if (!rules || rules.length === 0) {
                return { valid: true, errors: [] };
            }

            const value = field.type === 'checkbox' ? field.checked : field.value;
            const errors = [];

            for (const rule of rules) {
                const error = rule.validator(value, rule.fieldName);
                if (error) {
                    errors.push(error);
                    break; // Show one error at a time
                }
            }

            return { valid: errors.length === 0, errors };
        }

        validateForm() {
            const results = { valid: true, errors: {} };
            let firstErrorField = null;

            this.form.querySelectorAll('input, textarea, select').forEach(field => {
                const fieldKey = field.name || field.id;
                if (!fieldKey) return;

                const result = this.validateField(field);

                if (!result.valid) {
                    results.valid = false;
                    results.errors[fieldKey] = result.errors;
                    this.showFieldError(field, result.errors[0]);

                    if (!firstErrorField) {
                        firstErrorField = field;
                    }
                } else {
                    this.clearFieldError(field);
                    if (this.options.showSuccessState && field.value) {
                        this.showFieldSuccess(field);
                    }
                }
            });

            if (!results.valid && this.options.scrollToFirstError && firstErrorField) {
                firstErrorField.scrollIntoView({ behavior: 'smooth', block: 'center' });
                firstErrorField.focus();
            }

            return results;
        }

        handleBlur(e) {
            const field = e.target;
            if (!field.matches('input, textarea, select')) return;

            const result = this.validateField(field);
            if (!result.valid) {
                this.showFieldError(field, result.errors[0]);
            } else {
                this.clearFieldError(field);
            }
        }

        handleInput(e) {
            const field = e.target;
            if (!field.matches('input, textarea, select')) return;

            // Only clear error on input, don't show new errors until blur
            if (field.classList.contains('is-invalid')) {
                const result = this.validateField(field);
                if (result.valid) {
                    this.clearFieldError(field);
                }
            }
        }

        handleSubmit(e) {
            const result = this.validateForm();

            if (!result.valid) {
                e.preventDefault();
                e.stopPropagation();

                // Show toast with summary
                if (typeof showAlert === 'function') {
                    const errorCount = Object.keys(result.errors).length;
                    showAlert('error', `Please fix ${errorCount} validation error${errorCount > 1 ? 's' : ''} before submitting.`);
                }
            }
        }

        showFieldError(field, message) {
            // Add invalid class
            field.classList.remove('is-valid');
            field.classList.add('is-invalid');

            // Find or create error container
            let errorDiv = field.parentElement.querySelector('.invalid-feedback');
            if (!errorDiv) {
                errorDiv = document.createElement('div');
                errorDiv.className = 'invalid-feedback';

                // Insert after input (or input-group if present)
                const inputGroup = field.closest('.input-group');
                if (inputGroup) {
                    inputGroup.parentElement.insertBefore(errorDiv, inputGroup.nextSibling);
                } else {
                    field.parentElement.insertBefore(errorDiv, field.nextSibling);
                }
            }

            errorDiv.textContent = message;
            errorDiv.style.display = 'block';
        }

        clearFieldError(field) {
            field.classList.remove('is-invalid');

            const errorDiv = field.parentElement.querySelector('.invalid-feedback');
            if (errorDiv) {
                errorDiv.style.display = 'none';
            }
        }

        showFieldSuccess(field) {
            field.classList.remove('is-invalid');
            field.classList.add('is-valid');
        }

        /**
         * Display server-side errors returned from API
         * Matches DRF serializer error format: { field_name: ["error message"] }
         */
        showServerErrors(errors) {
            // Handle non-field errors
            if (errors.non_field_errors) {
                if (typeof showAlert === 'function') {
                    showAlert('error', errors.non_field_errors.join(' '));
                }
            }

            // Handle field errors
            for (const [fieldName, messages] of Object.entries(errors)) {
                if (fieldName === 'non_field_errors' || fieldName === 'detail') continue;

                const field = this.form.querySelector(`[name="${fieldName}"]`) ||
                              this.form.querySelector(`#${fieldName}`);

                if (field) {
                    const message = Array.isArray(messages) ? messages[0] : messages;
                    this.showFieldError(field, message);
                }
            }

            // Handle general error message
            if (errors.detail) {
                if (typeof showAlert === 'function') {
                    showAlert('error', errors.detail);
                }
            }
        }

        /**
         * Clear all errors from the form
         */
        clearAllErrors() {
            this.form.querySelectorAll('.is-invalid').forEach(field => {
                this.clearFieldError(field);
            });
            this.form.querySelectorAll('.is-valid').forEach(field => {
                field.classList.remove('is-valid');
            });
        }
    }

    // Auto-initialize forms with data-validate attribute
    function initValidation() {
        document.querySelectorAll('form[data-validate]').forEach(form => {
            new FormValidator(form);
        });

        // Also initialize forms with data-unsaved-guard (our CMS forms)
        document.querySelectorAll('form[data-unsaved-guard]').forEach(form => {
            if (!form.hasAttribute('data-validator-initialized')) {
                new FormValidator(form, { validateOnBlur: true });
                form.setAttribute('data-validator-initialized', 'true');
            }
        });
    }

    // Initialize when DOM is ready
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initValidation);
    } else {
        initValidation();
    }

    // Expose for manual usage
    window.FormValidator = FormValidator;
    window.validators = validators;

})();
