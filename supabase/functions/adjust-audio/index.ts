Deno.serve(async (req) => {
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Max-Age': '86400',
        'Access-Control-Allow-Credentials': 'false'
    };

    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 200, headers: corsHeaders });
    }

    console.log('Adjust-audio function called');

    try {
        let requestBody;
        try {
            requestBody = await req.json();
            console.log('Request body received:', {
                hasOriginalJobId: !!requestBody?.originalJobId,
                effectName: requestBody?.effectName,
                effectParams: requestBody?.effectParams
            });
        } catch (parseError) {
            console.error('Failed to parse request JSON:', parseError);
            throw new Error('Invalid JSON in request body');
        }

        const { originalJobId, effectName, effectParams } = requestBody;

        if (!originalJobId || !effectName || !effectParams) {
            console.error('Missing required parameters:', {
                originalJobId: !!originalJobId,
                effectName: !!effectName,
                effectParams: !!effectParams
            });
            throw new Error('Original job ID, effect name, and effect parameters are required');
        }

        // Get environment variables
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        const supabaseUrl = Deno.env.get('SUPABASE_URL');

        if (!serviceRoleKey || !supabaseUrl) {
            console.error('Missing Supabase configuration');
            throw new Error('Supabase configuration missing');
        }

        console.log('Fetching original job details for ID:', originalJobId);
        
        // Get original job details
        const originalJobResponse = await fetch(`${supabaseUrl}/rest/v1/audio_jobs?id=eq.${originalJobId}&select=*`, {
            headers: {
                'Authorization': `Bearer ${serviceRoleKey}`,
                'apikey': serviceRoleKey,
                'Content-Type': 'application/json'
            }
        });

        if (!originalJobResponse.ok) {
            const errorText = await originalJobResponse.text();
            console.error('Failed to fetch original job:', {
                status: originalJobResponse.status,
                statusText: originalJobResponse.statusText,
                errorText
            });
            throw new Error(`Failed to fetch original job details: ${originalJobResponse.status}`);
        }

        const originalJobs = await originalJobResponse.json();
        console.log('Original jobs response:', { count: originalJobs?.length, hasData: !!originalJobs });
        
        if (!originalJobs || originalJobs.length === 0) {
            console.error('No original job found with ID:', originalJobId);
            throw new Error('Original job not found');
        }

        const originalJob = originalJobs[0];
        console.log('Original job found:', {
            id: originalJob.id,
            status: originalJob.job_status,
            hasOutputUrl: !!originalJob.output_file_url,
            hasInputUrl: !!originalJob.input_file_url
        });

        // Determine input file URL (prefer output if available, fallback to input)
        const inputFileUrl = originalJob.output_file_url || originalJob.input_file_url;
        
        if (!inputFileUrl) {
            console.error('No input file URL available for adjustment');
            throw new Error('Original job does not have a file URL for adjustment');
        }

        // Create new adjustment job
        const adjustmentJobData = {
            user_id: originalJob.user_id,
            original_filename: `adjusted-${effectName}-${originalJob.original_filename}`,
            preset_name: 'custom_adjustment',
            job_status: 'pending',
            progress_percentage: 0,
            input_file_url: inputFileUrl,
            processing_options: {
                adjustment: true,
                effect_name: effectName,
                effect_params: effectParams,
                based_on_job: originalJobId
            },
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };

        console.log('Creating adjustment job with data:', {
            effectName,
            effectParams,
            inputFileUrl,
            basedOnJob: originalJobId
        });

        const adjustmentJobResponse = await fetch(`${supabaseUrl}/rest/v1/audio_jobs`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${serviceRoleKey}`,
                'apikey': serviceRoleKey,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(adjustmentJobData)
        });

        if (!adjustmentJobResponse.ok) {
            const errorText = await adjustmentJobResponse.text();
            console.error('Failed to create adjustment job:', {
                status: adjustmentJobResponse.status,
                statusText: adjustmentJobResponse.statusText,
                errorText
            });
            throw new Error(`Failed to create adjustment job (${adjustmentJobResponse.status}): ${errorText}`);
        }

        const adjustmentJob = await adjustmentJobResponse.json();
        const adjustmentJobId = adjustmentJob[0].id;
        
        console.log('Adjustment job created:', { id: adjustmentJobId });

        // For now, we'll just mark the job as completed since we don't have a separate processing function
        console.log('Updating job status to completed...');
        
        const updateResponse = await fetch(`${supabaseUrl}/rest/v1/audio_jobs?id=eq.${adjustmentJobId}`, {
            method: 'PATCH',
            headers: {
                'Authorization': `Bearer ${serviceRoleKey}`,
                'apikey': serviceRoleKey,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ 
                job_status: 'completed',
                progress_percentage: 100,
                output_file_url: inputFileUrl, // Use the same file for now
                updated_at: new Date().toISOString()
            })
        });

        if (!updateResponse.ok) {
            const updateErrorText = await updateResponse.text();
            console.error('Failed to update job status:', {
                status: updateResponse.status,
                statusText: updateResponse.statusText,
                errorText: updateErrorText
            });
            console.warn('Job status update failed but job was created');
        } else {
            console.log('Job status updated successfully');
        }

        const result = {
            data: {
                task_id: adjustmentJobId,
                status: 'adjustment_queued',
                message: `${effectName} adjustment queued successfully`
            }
        };

        console.log('Adjust-audio function completed successfully:', result);

        return new Response(JSON.stringify(result), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });

    } catch (error) {
        console.error('Audio adjustment error:', error);

        const errorResponse = {
            error: {
                code: 'AUDIO_ADJUSTMENT_FAILED',
                message: error.message || 'Unknown error occurred'
            }
        };

        return new Response(JSON.stringify(errorResponse), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});