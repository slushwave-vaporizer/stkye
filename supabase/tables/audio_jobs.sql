CREATE TABLE audio_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID,
    original_filename TEXT NOT NULL,
    preset_name TEXT,
    job_status TEXT DEFAULT 'pending',
    progress_percentage INTEGER DEFAULT 0,
    error_message TEXT,
    input_file_url TEXT,
    output_file_url TEXT,
    reference_file_url TEXT,
    processing_options JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);