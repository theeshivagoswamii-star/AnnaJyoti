const validator = require('validator');

function validate(schema) {
    return (req, res, next) => {
        const errors = [];
        const data = { ...req.body, ...req.params, ...req.query };

        for (const [field, rules] of Object.entries(schema)) {
            const value = data[field];

            if (rules.required && (value === undefined || value === null || value === '')) {
                errors.push(`${rules.label || field} is required`);
                continue;
            }

            if (value === undefined || value === null || value === '') {
                continue;
            }

            if (rules.type === 'email' && !validator.isEmail(String(value))) {
                errors.push(`${rules.label || field} must be a valid email address`);
            }

            if (rules.type === 'phone' && !validator.isMobilePhone(String(value), 'en-IN')) {
                errors.push(`${rules.label || field} must be a valid Indian phone number`);
            }

            if (rules.type === 'number' && !validator.isNumeric(String(value))) {
                errors.push(`${rules.label || field} must be a number`);
            }

            if (rules.minLength && String(value).length < rules.minLength) {
                errors.push(`${rules.label || field} must be at least ${rules.minLength} characters`);
            }

            if (rules.maxLength && String(value).length > rules.maxLength) {
                errors.push(`${rules.label || field} must not exceed ${rules.maxLength} characters`);
            }

            if (rules.min && Number(value) < rules.min) {
                errors.push(`${rules.label || field} must be at least ${rules.min}`);
            }

            if (rules.max && Number(value) > rules.max) {
                errors.push(`${rules.label || field} must not exceed ${rules.max}`);
            }

            if (rules.enum && !rules.enum.includes(value)) {
                errors.push(`${rules.label || field} must be one of: ${rules.enum.join(', ')}`);
            }

            if (rules.custom && typeof rules.custom === 'function') {
                const customError = rules.custom(value, data);
                if (customError) {
                    errors.push(customError);
                }
            }
        }

        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'Validation failed',
                errors: errors
            });
        }

        next();
    };
}

const registerSchema = {
    name: { required: true, label: 'Name', minLength: 2, maxLength: 100 },
    email: { required: true, type: 'email', label: 'Email' },
    password: { required: true, label: 'Password', minLength: 8, maxLength: 128 },
    phone: { type: 'phone', label: 'Phone' },
    city: { label: 'City', maxLength: 100 }
};

const loginSchema = {
    email: { required: true, type: 'email', label: 'Email' },
    password: { required: true, label: 'Password' }
};

const donationSchema = {
    title: { required: true, label: 'Title', minLength: 3, maxLength: 255 },
    category: { 
        required: true, 
        label: 'Category',
        enum: ['food_home', 'food_restaurant', 'food_event', 'food_wedding', 'clothes', 'books', 'furniture', 'electronics', 'hostel_items', 'other']
    },
    description: { label: 'Description', maxLength: 2000 },
    quantity: { type: 'number', label: 'Quantity', min: 1 },
    city: { required: true, label: 'City' },
    pincode: { label: 'Pincode', maxLength: 10 }
};

const ngoRegisterSchema = {
    name: { required: true, label: 'NGO Name', minLength: 2, maxLength: 200 },
    registration_number: { required: true, label: 'Registration Number' },
    description: { required: true, label: 'Description', minLength: 20 },
    phone: { required: true, type: 'phone', label: 'Phone' },
    city: { required: true, label: 'City' },
    state: { required: true, label: 'State' }
};

const volunteerSchema = {
    name: { required: true, label: 'Name', minLength: 2 },
    phone: { required: true, type: 'phone', label: 'Phone' },
    city: { required: true, label: 'City' },
    vehicle_type: { required: true, label: 'Vehicle Type' }
};

const contactSchema = {
    name: { required: true, label: 'Name', minLength: 2 },
    email: { required: true, type: 'email', label: 'Email' },
    subject: { required: true, label: 'Subject' },
    message: { required: true, label: 'Message', minLength: 10 }
};

const storySchema = {
    title: { required: true, label: 'Title', minLength: 5, maxLength: 255 },
    content: { required: true, label: 'Content', minLength: 50 },
    category: { required: true, label: 'Category' }
};

const commentSchema = {
    content: { required: true, label: 'Comment', minLength: 1, maxLength: 1000 }
};

module.exports = {
    validate,
    registerSchema,
    loginSchema,
    donationSchema,
    ngoRegisterSchema,
    volunteerSchema,
    contactSchema,
    storySchema,
    commentSchema
};