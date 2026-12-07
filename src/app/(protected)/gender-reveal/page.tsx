'use client';

import Gallery from '@/components/BabyShower/Gallery';

// The photo grid is the shared gallery, so paging stops at the end of the
// folder (disabled "No More Images") and the lightbox is keyboard-closable.
const GenderRevealPage = () => (
  <div className="container mt-5 mb-5">
    <div className="row">
      <div className="col-12">
        <div className="d-flex justify-content-between align-items-center mb-4">
          <h4>Gender Reveal Party</h4>
          <h4 className="text-muted">January 21, 2023</h4>
        </div>
      </div>
    </div>

    {/* Video Section */}
    <div className="row mb-5">
      <div className="col-12">
        <div className="ratio ratio-16x9">
          <iframe
            src="https://www.youtube.com/embed/lCzy6_hpcwc"
            title="Gender Reveal"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          ></iframe>
        </div>
      </div>
    </div>

    <Gallery folder="gender-reveal" limit={3} />
  </div>
);

export default GenderRevealPage;
