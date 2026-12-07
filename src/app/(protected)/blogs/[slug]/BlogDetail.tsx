"use client";
import { useState, useEffect, useRef } from "react";
import { notFound } from "next/navigation";
import dynamic from "next/dynamic";
import { supabase } from "@/lib/supabase";
import Image from "next/image";
import parse from 'html-react-parser';
import Loading from '@/app/loading';
import { normalizeYoutubeUrl } from "@/lib/youtube";
import { Blog } from "@/types/blog";
import { toMediaUrl } from "@/lib/media";
import { FaPen } from "react-icons/fa";

// Only Steven ever opens the editor, so readers never download it.
const LetterEditor = dynamic(() => import("@/components/Blog/LetterEditor"), { ssr: false });

const fetchBlogData = async (slug: string) => {
  const { data, error } = await supabase
    .from("blogs")
    .select("*")
    .eq("slug", slug)
    .single();

  if (error) {
    console.error("Error fetching blogs:", error);
    return null;
  }

  return data;
};

const formatDate = (dateString: string) => {
  const [year, month, day] = dateString.split('-');
  return new Date(+year, +month - 1, +day).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
};

const BlogDetailPage = ({ slug }: { slug: string }) => {
  const [blog, setBlog] = useState<Blog | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isAudioLoading, setIsAudioLoading] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishNotice, setPublishNotice] = useState('');
  const [publishError, setPublishError] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  // Bumped when the letter text changes, so a narration request started for the
  // old text cannot put its clip back on the page.
  const audioGeneration = useRef(0);

  // Load blog data
  useEffect(() => {
    const loadBlog = async () => {
      setIsLoading(true);
      const [blogData, { data: admin }] = await Promise.all([
        fetchBlogData(slug), supabase.rpc('is_mila_admin'),
      ]);
      setBlog(blogData);
      setIsAdmin(admin === true);
      setPublishNotice('');
      setPublishError('');
      // A letter with no body yet opens straight into the editor for Steven.
      setIsEditing(admin === true && !!blogData && !blogData.content?.trim());
      setIsLoading(false);
    };
    loadBlog();
  }, [slug]);

  const handlePublish = async () => {
    if (!isAdmin || !blog?.is_draft || isPublishing || isEditing) return;
    setIsPublishing(true);
    setPublishNotice('');
    setPublishError('');
    try {
      const response = await fetch(`/api/blog/${encodeURIComponent(slug)}/publish`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setBlog(data.blog);
      setPublishNotice('Letter published. Signed-in visitors can now read it.');
    } catch (error) {
      setPublishError(error instanceof Error ? error.message : 'Unable to publish the letter. Please reload before retrying.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleEdit = () => {
    if (!blog || !isAdmin) return;
    setPublishNotice('');
    setPublishError('');
    setIsEditing(true);
  };

  const handleLetterSaved = (saved: Blog) => {
    setBlog(saved);
    setIsEditing(false);
    // The server stops serving the old narration, so drop any audio loaded or
    // still loading this visit too.
    audioGeneration.current++;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setIsAudioLoading(false);
    setPublishNotice(saved.is_draft ? 'Draft saved.' : 'Letter saved.');
  };

  const handleListen = async () => {
    // If already generated, just play/pause
    if (audioUrl) {
      if (audioRef.current?.paused) {
        audioRef.current?.play();
      } else {
        audioRef.current?.pause();
      }
      return;
    }
  
    const generation = audioGeneration.current;
    const isCurrent = () => generation === audioGeneration.current;
    setIsAudioLoading(true);
    try {
      // The route answers 202 while a long letter is still being generated;
      // keep polling inside this call so the spinner and error handling cover it.
      for (;;) {
        const res = await fetch(`/api/blog/${encodeURIComponent(slug)}/audio`, {
          headers: { Accept: "audio/mpeg,application/json" },
          cache: "no-store",
        });
        if (!isCurrent()) return;
        if (res.status === 202) {
          await new Promise(resolve => setTimeout(resolve, 2000));
          if (!isCurrent()) return;
          continue;
        }
        if (!res.ok) {
          let details = "";
          try {
            const j = await res.json();
            details = j?.error || JSON.stringify(j);
          } catch {}
          throw new Error(details || `${res.status} ${res.statusText}`);
        }
        const blob = await res.blob();
        if (!isCurrent()) return;
        setAudioUrl(URL.createObjectURL(blob));
        // Play once the player has rendered with the new URL.
        setTimeout(() => audioRef.current?.play(), 0);
        return;
      }
    } catch (err) {
      if (!isCurrent()) return;
      console.error("Audio fetch error:", err);
      const errorMessage =
        err instanceof Error
          ? `Error: ${err.name} - ${err.message}`
          : "An unknown error occurred";
      alert(
        `Sorry, unable to fetch audio. ${errorMessage}\n\nNote: Longer blog posts may take more time to generate audio.`
      );
    } finally {
      if (isCurrent()) setIsAudioLoading(false);
    }
  };
  

  if (isLoading) return <Loading />;
  if (!blog) return notFound();

  const videoEmbedUrl = normalizeYoutubeUrl(blog.video_url);

  return (
    <div className="container mt-5">
      {publishNotice && <p className="alert alert-success" role="status">{publishNotice}</p>}
      {publishError && <p className="alert alert-danger" role="alert">{publishError}</p>}
      {/* Header with Listen control */}
      <div className={`blog-header letter-header mb-4${blog.is_draft && isAdmin ? ' has-publish' : ''}`}>
        {blog.is_draft && isAdmin && <div className="draft-actions">
          <button className="btn btn-success" onClick={handlePublish} disabled={isPublishing || isEditing}>
            {isPublishing ? 'Publishing…' : 'Publish Letter'}
          </button>
        </div>}
        <h4 className="letter-greeting mb-0">My Precious Mila,</h4>
        <strong className="letter-date">{formatDate(blog.date)}</strong>
        <div className="letter-controls">
        {isAdmin && (
          <button type="button" className="btn btn-sm btn-outline-secondary letter-edit-button" onClick={handleEdit}
            disabled={isEditing || isPublishing}>
            <FaPen aria-hidden /> Edit
          </button>
        )}
        <button
          onClick={handleListen}
          disabled={isAudioLoading || isEditing || blog.is_draft || !blog.content.trim()}
          className="listen-button"
          style={{
            background: 'none',
            border: 'none',
            padding: '8px 16px',
            borderRadius: '20px',
            cursor: 'pointer',
            transition: 'all 0.3s ease',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            color: '#4a5568',
            fontSize: '0.95rem',
            fontWeight: 500,
            backgroundColor: isAudioLoading ? '#f3f4f6' : '#f8fafc',
            boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
            whiteSpace: 'nowrap'
          }}
          onMouseOver={(e) => {
            if (!isAudioLoading) {
              e.currentTarget.style.backgroundColor = '#f1f5f9';
              e.currentTarget.style.transform = 'translateY(-1px)';
            }
          }}
          onMouseOut={(e) => {
            if (!isAudioLoading) {
              e.currentTarget.style.backgroundColor = '#f8fafc';
              e.currentTarget.style.transform = 'translateY(0)';
            }
          }}
        >
          {isAudioLoading ? (
            <>
              <div className="loading-spinner" style={{
                width: '16px',
                height: '16px',
                border: '2px solid #e2e8f0',
                borderTop: '2px solid #4a5568',
                borderRadius: '50%',
                animation: 'spin 1s linear infinite'
              }} />
              Generating audio...
            </>
          ) : (
            <>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M8 5.14V19.14L19 12.14L8 5.14Z" fill="currentColor"/>
              </svg>
              Listen
            </>
          )}
        </button>
        </div>
      </div>

      {/* Audio player (once loaded) */}
      {audioUrl && (
        <div className="modern-audio-player" style={{
          maxWidth: '600px',
          margin: '0 auto 2rem',
          padding: '1rem',
          borderRadius: '12px',
          backgroundColor: '#f8fafc',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)'
        }}>
          <audio
            ref={audioRef}
            src={audioUrl}
            controls
            className="custom-audio-player"
          />
        </div>
      )}

      {/* Blog content */}
      {isEditing ? (
        <LetterEditor slug={slug} initialHtml={blog.content} onSaved={handleLetterSaved} onCancel={() => setIsEditing(false)} />
      ) : (
        <div className="blog-content mb-4">
          {parse(blog.content)}
        </div>
      )}

      <div className="mt-5" style={{ padding: '0 10%' }}>
        <strong>With all the love in the world,</strong>
        <p>Your Papa</p>
      </div>

      {/* Detail image + video + modal preview */}
      {(blog.detail_image || videoEmbedUrl || (blog.additional_images && blog.additional_images.length > 0)) && (
        <div className="blog-footer mb-5">
          <div className="row g-3">
            {/* Main detail image */}
            {blog.detail_image && (
              <div className="col-md-6 col-sm-12">
                <Image
                  src={toMediaUrl(blog.detail_image)}
                  unoptimized
                  alt={blog.title}
                  width={400}
                  height={300}
                  className="img-fluid rounded"
                  style={{ 
                    width: "100%",
                    objectFit: "cover", 
                    cursor: "pointer",

                  }}
                  onClick={() => setSelectedImage(toMediaUrl(blog.detail_image))}
                />
              </div>
            )}

            {/* Video Section */}
            {videoEmbedUrl && (
              <div className={blog.detail_image ? "col-md-6 col-sm-12" : "col-12"}>
                <div
                  className="ratio ratio-4x3 mx-auto"
                  style={{
                    maxWidth: blog.detail_image ? "100%" : "560px",
                  }}
                >
                  <iframe
                    src={videoEmbedUrl}
                    title={blog.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  ></iframe>
                </div>
              </div>
            )}

            {/* Additional images gallery */}
            {blog.additional_images && blog.additional_images.length > 0 && (
              <>
                {blog.additional_images.map((imageUrl, index) => (
                  <div key={index} className={blog.detail_image || videoEmbedUrl ? "col-md-6 col-sm-12" : "col-md-4 col-sm-6"}>
                    <Image
                      src={toMediaUrl(imageUrl)}
                      unoptimized
                      alt={`${blog.title} - Photo ${index + 1}`}
                      width={400}
                      height={300}
                      className="img-fluid rounded"
                      style={{ 
                        objectFit: "cover", 
                        cursor: "pointer",
                      }}
                      onClick={() => setSelectedImage(toMediaUrl(imageUrl))}
                    />
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {selectedImage && (
        <div
          className="modal fade show d-block"
          style={{
            backgroundColor: 'rgba(0,0,0,0.8)',
            backdropFilter: 'blur(5px)',
            transition: 'all 0.3s ease-in-out'
          }}
          onClick={() => setSelectedImage(null)}
        >
          <div
            className="modal-dialog modal-dialog-centered modal-lg"
            style={{
              transform: 'scale(1)',
              opacity: 1,
              animation: 'modalPop 0.3s ease-out'
            }}
          >
            <div className="modal-content border-0 shadow-lg">
              <div className="modal-body p-0 position-relative">
                <button
                  type="button"
                  className="btn-close position-absolute top-0 end-0 m-3 p-2"
                  onClick={(e) => { e.stopPropagation(); setSelectedImage(null); }}
                  style={{
                    backgroundColor: 'white',
                    borderRadius: '50%',
                    padding: '0.5rem',
                    boxShadow: '0 2px 5px rgba(0,0,0,0.2)',
                    zIndex: 1,
                    opacity: 0.8,
                    transition: 'opacity 0.2s ease'
                  }}
                  onMouseOver={(e) => e.currentTarget.style.opacity = '1'}
                  onMouseOut={(e) => e.currentTarget.style.opacity = '0.8'}
                />
                <Image
                  src={selectedImage}
                  unoptimized
                  alt="Preview"
                  width={800}
                  height={600}
                  className="img-fluid rounded"
                  style={{
                    width: '100%',
                    height: 'auto',
                    objectFit: 'contain',
                    maxHeight: '80vh'
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add keyframes for loading spinner and audio player styles */}
      <style jsx global>{`
        .letter-header {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          grid-template-areas: 'greeting greeting' 'date listen';
          align-items: center;
          gap: 12px 16px;
        }
        .letter-header.has-publish { grid-template-areas: 'publish publish' 'greeting greeting' 'date listen'; }
        .letter-greeting { grid-area: greeting; }
        .letter-date { grid-area: date; }
        .letter-header .draft-actions { grid-area: publish; justify-self: end; display: flex; flex-wrap: wrap; gap: 8px; }
        .letter-header .letter-controls { grid-area: listen; justify-self: end; display: flex; align-items: center; gap: 8px; }
        .letter-header .letter-edit-button { display: inline-flex; align-items: center; gap: 6px; width: auto; border-radius: 20px; }
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }

        .custom-audio-player {
          width: 100%;
          height: 40px;
          border-radius: 8px;
          background-color: transparent;
        }

        .custom-audio-player::-webkit-media-controls-panel {
          background-color: transparent;
        }

        .custom-audio-player::-webkit-media-controls-current-time-display,
        .custom-audio-player::-webkit-media-controls-time-remaining-display {
          color: #4a5568;
        }
      `}</style>
    </div>
  );
};

export default BlogDetailPage;
