const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');

const uploadDir = path.join(__dirname, '..', 'uploads');

if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        const subDir = path.join(uploadDir, getSubDirectory(file));
        if (!fs.existsSync(subDir)) {
            fs.mkdirSync(subDir, { recursive: true });
        }
        cb(null, subDir);
    },
    filename: function (req, file, cb) {
        const uniqueName = uuidv4() + path.extname(file.originalname).toLowerCase();
        cb(null, uniqueName);
    }
});

function getSubDirectory(file) {
    const mimeType = file.mimetype;
    if (mimeType.startsWith('image/')) return 'images';
    if (mimeType === 'application/pdf') return 'documents';
    return 'others';
}

function fileFilter(req, file, cb) {
    const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const allowedDocTypes = ['application/pdf', 'image/jpeg', 'image/png'];
    
    const fieldName = file.fieldname;
    
    if (fieldName === 'images' || fieldName === 'avatar' || fieldName === 'logo' || fieldName === 'cover_image') {
        if (allowedImageTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only JPG, PNG, WebP, and GIF images are allowed'), false);
        }
    } else if (fieldName === 'documents') {
        if (allowedDocTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Only PDF, JPG, and PNG files are allowed for documents'), false);
        }
    } else {
        cb(null, true);
    }
}

const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 10
    }
});

const uploadSingle = upload.single('file');
const uploadMultiple = upload.array('images', 5);
const uploadDocuments = upload.array('documents', 5);
const uploadAny = upload.any();

function handleMulterError(err, req, res, next) {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                success: false,
                message: 'File too large. Maximum size is 5MB.'
            });
        }
        if (err.code === 'LIMIT_FILE_COUNT') {
            return res.status(400).json({
                success: false,
                message: 'Too many files. Maximum is 5 files.'
            });
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
            return res.status(400).json({
                success: false,
                message: 'Unexpected file field.'
            });
        }
        return res.status(400).json({
            success: false,
            message: 'File upload error: ' + err.message
        });
    }
    
    if (err) {
        return res.status(400).json({
            success: false,
            message: err.message || 'File upload failed'
        });
    }
    
    next();
}

function getFileUrl(req, filename) {
    if (!filename) return null;
    const baseUrl = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
    return `${baseUrl}/uploads/${filename}`;
}

function getFileUrls(req, files) {
    if (!files || files.length === 0) return [];
    return files.map(file => getFileUrl(req, file.filename));
}

function deleteFile(filePath) {
    const fullPath = path.join(uploadDir, filePath);
    if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
        return true;
    }
    return false;
}

module.exports = {
    upload,
    uploadSingle,
    uploadMultiple,
    uploadDocuments,
    uploadAny,
    handleMulterError,
    getFileUrl,
    getFileUrls,
    deleteFile,
    uploadDir
};