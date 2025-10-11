import * as Yup from "yup";

// Country-specific phone number lengths
const COUNTRY_PHONE_LENGTHS: Record<string, number> = {
  "+91": 10,  // India
  "+1": 10,   // United States
  "+44": 10,  // United Kingdom
  "+971": 9,  // United Arab Emirates
  "+61": 9,   // Australia
};

export const phoneNumberSchema = Yup.object().shape({
  phone: Yup.string()
    .required("Phone number is required")
    .matches(/^[0-9]+$/, "Phone number must contain only digits")
    .test("country-length", "Invalid phone number length for selected country", function(value) {
      const { callingCode } = this.parent;
      const expectedLength = COUNTRY_PHONE_LENGTHS[callingCode] || 10;
      return !value || value.length === expectedLength;
    }),
  callingCode: Yup.string().required("Country code is required"),
});

export const addUserInfoSchema = Yup.object().shape({
  fullName: Yup.string()
    .required("Full name is required")
    .min(3, "Full name must be at least 3 characters"),
  dob: Yup.string()
    .required("Date of birth is required")
    .matches(/^\d{2}\/\d{2}\/\d{4}$/, "Invalid date format DD/MM/YYYY")
    .test("age", "You must be at least 13 years old", (value) => {
      if (!value) return false;
      const [day, month, year] = value.split("/").map(Number);
      const dobDate = new Date(year, month - 1, day);
      const today = new Date();
      const age = today.getFullYear() - dobDate.getFullYear();
      return (
        age > 13 ||
        (age === 13 &&
          (today.getMonth() > dobDate.getMonth() ||
            (today.getMonth() === dobDate.getMonth() &&
              today.getDate() >= dobDate.getDate())))
      );
    }),
});

export const otpSchema = Yup.object().shape({
  otp: Yup.array()
    .of(Yup.string().matches(/^\d$/, "Must be a number"))
    .length(6, "OTP must be 6 digits")
    .test("complete", "OTP must be fully entered", (otp) =>
      otp?.every((digit) => digit && digit.trim() !== "")
    ),
});
