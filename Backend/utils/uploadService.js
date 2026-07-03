require('dotenv').config();
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

let supabaseClient = null;

function getSupabaseClient() {
    if (supabaseClient) return supabaseClient;

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

    if (!supabaseUrl || !supabaseKey || supabaseUrl === 'https://your-project.supabase.co') {
        console.warn('Supabase not configured. Using local storage for uploads.');
        return null;
    }

    try {
        const { createClient } = require('@supabase/supabase-js');
        supabaseClient = createClient(supabaseUrl, supabaseKey);
        console.log('Supabase storage service ready');
        return supabaseClient;
    } catch (error) {
        console.warn('Supabase package not installed. Using local storage.');
        return null;
    }
}

async function uploadToSupabase(file, bucket = 'uploads') {
    const supabase = getSupabaseClient();

    if (!supabase) {
        return uploadLocal(file);
    }

    try {
        const fileExt = path.extname(file.originalname).toLowerCase();
        const fileName = `${uuidv4()}${fileExt}`;
        const filePath = `${bucket}/${fileName}`;

        const fileBuffer = fs.readFileSync(file.path);

        const { data, error } = await supabase.storage
            .from(bucket)
            .upload(filePath, fileBuffer, {
                contentType: file.mimetype,
                cacheControl: '31536000',
                upsert: false
            });

        if (error) {
            console.error('Supabase upload error:', error.message);
            return uploadLocal(file);
        }

        const { data: urlData } = supabase.storage
            .from(bucket)
            .getPublicUrl(filePath);

        fs.unlinkSync(file.path);

        return {
            success: true,
            url: urlData.publicUrl,
            path: filePath,
            provider: 'supabase'
        };

    } catch (error) {
        console.error('Supabase upload failed:', error.message);
        return uploadLocal(file);
    }
}

function uploadLocal(file) {
    const uploadDir = path.join(__dirname, '..', 'uploads');
    
    if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
    }

    const fileExt = path.extname(file.originalname).toLowerCase();
    const fileName = `${uuidv4()}${fileExt}`;
    const destPath = path.join(uploadDir, fileName);

    try {
        if (file.path && fs.existsSync(file.path)) {
            fs.copyFileSync(file.path, destPath);
            fs.unlinkSync(file.path);
        }

        const baseUrl = process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`;
        const url = `${baseUrl}/uploads/${fileName}`;

        return {
            success: true,
            url: url,
            path: fileName,
            provider: 'local'
        };
    } catch (error) {
        console.error('Local upload failed:', error.message);
        return {
            success: false,
            error: error.message
        };
    }
}

async function uploadMultipleFiles(files, bucket = 'uploads') {
    if (!files || files.length === 0) return [];

    const uploadPromises = files.map(file => uploadToSupabase(file, bucket));
    const results = await Promise.all(uploadPromises);

    return results
        .filter(result => result.success)
        .map(result => result.url);
}

async function deleteFile(filePath, bucket = 'uploads') {
    const supabase = getSupabaseClient();

    if (supabase) {
        try {
            const { error } = await supabase.storage
                .from(bucket)
                .remove([filePath]);

            if (error) {
                console.error('Supabase delete error:', error.message);
            } else {
                return true;
            }
        } catch (error) {
            console.error('Supabase delete failed:', error.message);
        }
    }

    const localPath = path.join(__dirname, '..', 'uploads', filePath);
    if (fs.existsSync(localPath)) {
        fs.unlinkSync(localPath);
        return true;
    }

    return false;
}

module.exports = {
    uploadToSupabase,
    uploadLocal,
    uploadMultipleFiles,
    deleteFile,
    getSupabaseClient
};