Deno.serve(async (req) => {
    const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS, PUT, DELETE, PATCH',
        'Access-Control-Max-Age': '86400',
        'Access-Control-Allow-Credentials': 'false'
    };

    if (req.method === 'OPTIONS') {
        return new Response(null, { status: 200, headers: corsHeaders });
    }

    try {
        let requestBody;
        try {
            requestBody = await req.json();
            console.log('Request received:', { 
                hasAudioData: !!requestBody?.audioData, 
                fileName: requestBody?.fileName, 
                preset: requestBody?.preset,
                hasReferenceAudio: !!requestBody?.referenceAudioData,
                audioDataType: typeof requestBody?.audioData,
                audioDataLength: requestBody?.audioData?.length || 0
            });
        } catch (parseError) {
            console.error('Failed to parse request JSON:', parseError);
            throw new Error('Invalid JSON in request body');
        }

        const { audioData, fileName, preset, referenceAudioData } = requestBody;

        if (!audioData || !fileName) {
            console.error('Missing required parameters:', { audioData: !!audioData, fileName: !!fileName });
            throw new Error('Audio data and filename are required');
        }

        // Get environment variables
        const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        const supabaseUrl = Deno.env.get('SUPABASE_URL');

        if (!serviceRoleKey || !supabaseUrl) {
            throw new Error('Supabase configuration missing');
        }

        // Extract base64 data from data URL
        if (!audioData.includes(',')) {
            throw new Error('Invalid data URL format - missing comma separator');
        }
        
        const base64Data = audioData.split(',')[1];
        if (!base64Data) {
            throw new Error('No base64 data found after comma separator');
        }
        
        const mimeType = audioData.split(';')[0].split(':')[1];
        if (!mimeType) {
            throw new Error('Could not extract MIME type from data URL');
        }

        // Convert base64 to binary with proper binary data handling
        let binaryData;
        try {
            // Use proper base64 decoding for binary data
            // atob returns a string where each character represents a byte value
            const binaryString = atob(base64Data);
            // Convert to Uint8Array properly preserving all byte values (0-255)
            binaryData = new Uint8Array(binaryString.length);
            for (let i = 0; i < binaryString.length; i++) {
                binaryData[i] = binaryString.charCodeAt(i);
            }
            
            console.log('Base64 decode successful:', {
                originalLength: base64Data.length,
                binaryLength: binaryData.length,
                firstFewBytes: Array.from(binaryData.slice(0, 10))
            });
        } catch (decodeError) {
            console.error('Base64 decode error:', decodeError);
            throw new Error(`Failed to decode base64: ${decodeError.message}`);
        }

        // Generate unique filename
        const uniqueFileName = `${Date.now()}-${fileName}`;
        
        // Upload main audio file to Supabase Storage
        console.log('Attempting to upload to Supabase Storage...', { 
            fileName: uniqueFileName, 
            mimeType, 
            dataSize: binaryData.length 
        });
        
        const uploadResponse = await fetch(`${supabaseUrl}/storage/v1/object/audio-files/uploads/${uniqueFileName}`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': mimeType,
                'x-upsert': 'true'
            },
            body: binaryData
        });

        if (!uploadResponse.ok) {
            const errorText = await uploadResponse.text();
            console.error('Upload failed:', {
                status: uploadResponse.status,
                statusText: uploadResponse.statusText,
                errorText,
                headers: Object.fromEntries(uploadResponse.headers.entries())
            });
            throw new Error(`Upload failed (${uploadResponse.status}): ${errorText}`);
        }

        console.log('Upload successful:', {
            status: uploadResponse.status,
            fileName: uniqueFileName
        });

        // Get public URL for the uploaded file
        const inputFileUrl = `${supabaseUrl}/storage/v1/object/public/audio-files/uploads/${uniqueFileName}`;
        
        // Handle reference file upload if provided
        let referenceFileUrl = null;
        if (referenceAudioData) {
            try {
                if (!referenceAudioData.includes(',')) {
                    throw new Error('Invalid reference data URL format - missing comma separator');
                }
                
                const refBase64Data = referenceAudioData.split(',')[1];
                if (!refBase64Data) {
                    throw new Error('No base64 data found in reference file');
                }
                
                const refMimeType = referenceAudioData.split(';')[0].split(':')[1];
                
                // Proper base64 decoding for reference file
                const refBinaryString = atob(refBase64Data);
                const refBinaryData = new Uint8Array(refBinaryString.length);
                for (let i = 0; i < refBinaryString.length; i++) {
                    refBinaryData[i] = refBinaryString.charCodeAt(i);
                }
                
                const refFileName = `ref-${uniqueFileName}`;
                
                const refUploadResponse = await fetch(`${supabaseUrl}/storage/v1/object/audio-files/uploads/${refFileName}`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${serviceRoleKey}`,
                        'Content-Type': refMimeType,
                        'x-upsert': 'true'
                    },
                    body: refBinaryData
                });
                
                if (refUploadResponse.ok) {
                    referenceFileUrl = `${supabaseUrl}/storage/v1/object/public/audio-files/uploads/${refFileName}`;
                }
            } catch (refError) {
                console.warn('Reference file upload failed:', refError.message);
                // Don't fail the main upload if reference file fails
            }
        }

        // Get user ID from auth header if available (optional)
        let userId = null;
        const authHeader = req.headers.get('authorization');
        if (authHeader && authHeader.startsWith('Bearer ')) {
            try {
                const token = authHeader.replace('Bearer ', '');
                // Only try to get user if token is not the anon key
                if (token !== Deno.env.get('SUPABASE_ANON_KEY')) {
                    const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
                        headers: {
                            'Authorization': `Bearer ${token}`,
                            'apikey': serviceRoleKey
                        }
                    });
                    if (userResponse.ok) {
                        const userData = await userResponse.json();
                        userId = userData.id;
                    }
                }
            } catch (error) {
                console.log('Could not get user from token (continuing anonymously):', error.message);
            }
        }

        // Create job record in database
        console.log('Creating job record in database...', { userId, fileName, preset });
        
        const jobData = {
            user_id: userId,
            original_filename: fileName,
            file_path: `uploads/${uniqueFileName}`,
            preset_name: preset || 'slushwave',
            job_status: 'pending',
            progress_percentage: 0,
            input_file_url: inputFileUrl,
            reference_file_url: referenceFileUrl,
            processing_options: { preset },
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
        };

        const jobResponse = await fetch(`${supabaseUrl}/rest/v1/audio_jobs`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${serviceRoleKey}`,
                'apikey': serviceRoleKey,
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(jobData)
        });

        if (!jobResponse.ok) {
            const errorText = await jobResponse.text();
            console.error('Job creation failed:', {
                status: jobResponse.status,
                statusText: jobResponse.statusText,
                errorText
            });
            throw new Error(`Failed to create job (${jobResponse.status}): ${errorText}`);
        }

        const job = await jobResponse.json();
        console.log('Job created successfully:', { jobId: job[0]?.id });
        const jobId = job[0].id;

        // Trigger async processing
        const processResponse = await fetch(`${supabaseUrl}/functions/v1/process-audio`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${serviceRoleKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ jobId })
        });

        const result = {
            data: {
                jobId,
                status: 'uploaded',
                inputFileUrl,
                message: 'Audio file uploaded successfully, processing started'
            }
        };

        console.log('Upload-audio function completed successfully:', {
            jobId,
            inputFileUrl,
            referenceFileUrl,
            preset
        });

        return new Response(JSON.stringify(result), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });

    } catch (error) {
        console.error('Audio upload error:', error);

        const errorResponse = {
            error: {
                code: 'AUDIO_UPLOAD_FAILED',
                message: error.message
            }
        };

        return new Response(JSON.stringify(errorResponse), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
    }
});