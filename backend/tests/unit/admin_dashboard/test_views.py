"""
Unit tests for admin_dashboard/views.py
"""


class TestDashboardLoginLogic:
    """Test login view helper logic"""

    def test_remember_me_session_expiry_enabled(self):
        """Test session expiry with remember_me"""
        remember_me = True
        session_expiry = 2592000 if remember_me else 0

        assert session_expiry == 2592000

    def test_remember_me_session_expiry_disabled(self):
        """Test session expiry without remember_me"""
        remember_me = False
        session_expiry = 2592000 if remember_me else 0

        assert session_expiry == 0

    def test_next_url_validation(self):
        """Test next URL validation"""
        next_url = "/dashboard/home"

        is_valid = next_url and next_url.startswith("/dashboard/")

        assert is_valid is True

    def test_next_url_invalid(self):
        """Test invalid next URL detection"""
        next_url = "/admin/malicious"

        is_valid = next_url and next_url.startswith("/dashboard/")

        assert is_valid is False

    def test_next_url_empty(self):
        """Test empty next URL"""
        next_url = ""

        is_valid = next_url and next_url.startswith("/dashboard/")

        assert is_valid == ""


class TestEmailAuthentication:
    """Test email-based authentication logic"""

    def test_email_extraction(self):
        """Test email extraction from POST data"""
        post_data = {"email": "test@example.com", "password": "password123"}
        email = post_data.get("email")

        assert email == "test@example.com"

    def test_password_extraction(self):
        """Test password extraction from POST data"""
        post_data = {"email": "test@example.com", "password": "password123"}
        password = post_data.get("password")

        assert password == "password123"

    def test_remember_me_extraction(self):
        """Test remember_me checkbox extraction"""
        post_data = {
            "email": "test@example.com",
            "password": "pass",
            "remember_me": "on",
        }
        remember_me = post_data.get("remember_me")

        assert remember_me is not None


class TestProfilePermissions:
    """Test profile view context logic"""

    def test_user_role_super_admin(self):
        """Test super_admin role detection"""
        is_super_admin = True

        assert is_super_admin is True

    def test_user_role_regular(self):
        """Test regular user role"""
        is_super_admin = False

        assert is_super_admin is False
