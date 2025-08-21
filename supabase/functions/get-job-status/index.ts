Deno.serve(async (req) => {
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Max-Age': '86400',
        'Access-Control-Allow-Credentials': 'false'
    };

    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 200, headers: corsHeaders });
    }

    try {
        // Extract job ID from URL
        const url = new URL(req.url);
        const pathParts = url.pathname.split('/');
        const jobId = pathParts[pathParts.length - 1];

        if (!jobId) {
            throw new Error('Job ID is required');
        }

        // Get environment variables
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        const supabaseUrl = Deno.env.get('SUPABASE_URL');

        if (!serviceRoleKey || !supabaseUrl) {
            throw new Error('Supabase configuration missing');
        }

        // Fetch job status from database
        const jobResponse = await fetch(`${supabaseUrl}/rest/v1/audio_jobs?id=eq.${jobId}&select=*`, {
            headers: {
                'Authorization': `Bearer ${serviceRoleKey}`,
                'apikey': serviceRoleKey,
                'Content-Type': 'application/json'
            }
        });

        if (!jobResponse.ok) {
            const errorText = await jobResponse.text();
            throw new Error(`Failed to fetch job status: ${errorText}`);
        }

        const jobs = await jobResponse.json();
        if (!jobs || jobs.length === 0) {
            throw new Error('Job not found');
        }

        const job = jobs[0];

        // Transform the job data to match the original Flask API format
        let responseData;
        
        if (job.job_status === 'pending') {
            responseData = {
                state: 'PENDING',
                status: 'Processing queued...'
            };
        } else if (job.job_status === 'processing') {
            responseData = {
                state: 'PROGRESS',
                status: `Processing... ${job.progress_percentage}%`
            };
        } else if (job.job_status === 'completed') {
            responseData = {
                state: 'SUCCESS',
                status: 'Task completed!',
                result: job.output_file_url
            };
        } else if (job.job_status === 'failed') {
            responseData = {
                state: 'FAILURE',
                status: job.error_message || 'Processing failed'
            };
        } else {
            responseData = {
                state: 'PENDING',
                status: 'Unknown status'
            };
        }

        return new Response(JSON.stringify(responseData), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });

    } catch (error) {
        console.error('Get job status error:', error);

        const errorResponse = {
            state: 'FAILURE',
            status: error.message
        };

        return new Response(JSON.stringify(errorResponse), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});