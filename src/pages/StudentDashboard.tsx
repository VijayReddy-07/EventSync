import { useEffect, useState, useRef } from 'react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { supabase, Event, Registration } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import Header from '../components/Header';
import CertificateTemplate from '../components/CertificateTemplate';
import { Calendar, MapPin, Users, Clock, BookOpen, Award, Bell, Filter } from 'lucide-react';

export default function StudentDashboard() {
  const { profile } = useAuth();
  const [events, setEvents] = useState<Event[]>([]);
  const [myRegistrations, setMyRegistrations] = useState<Registration[]>([]);
  const [certificateCount, setCertificateCount] = useState(0);
  const [myCertificates, setMyCertificates] = useState<{
    id: string;
    type: 'participation' | 'winning';
    eventId?: string;
    eventTitle: string;
    eventDate: string;
    certificateCode: string | null;
    awardType?: string | null;
    certificateUrl?: string | null;
    email_sent?: boolean | null;
  }[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'upcoming' | 'registered' | 'not_registered'>('all');
  const [selectedEvent, setSelectedEvent] = useState<Event | null>(null);
  const [registrationSuccess, setRegistrationSuccess] = useState<{
    referenceCode: string;
    qrCodeUrl: string;
    eventTitle: string;
    studentEmail?: string | null;
  } | null>(null);

  useEffect(() => {
    loadEvents();
    loadMyRegistrations();
    loadCertificateCount();
  }, []);

  const loadEvents = async () => {
    try {
      const { data, error } = await supabase
        .from('events')
        .select('*')
        .eq('status', 'published')
        .order('event_date', { ascending: true });

      if (error) throw error;
      setEvents(data || []);
    } catch (error) {
      console.error('Error loading events:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadMyRegistrations = async () => {
    if (!profile) return;

    try {
      const { data, error } = await supabase
        .from('registrations')
        .select('*')
        .eq('student_id', profile.id);

      if (error) throw error;
      setMyRegistrations(data || []);
    } catch (error) {
      console.error('Error loading registrations:', error);
    }
  };

  const loadCertificateCount = async () => {
    if (!profile) return;

    try {
      const [{ count: certCount, error: certError }, { count: winCount, error: winError }] =
        await Promise.all([
          supabase
            .from('certificates')
            .select('*', { count: 'exact', head: true })
            .eq('student_id', profile.id),
          supabase
            .from('winning_certificates')
            .select('*', { count: 'exact', head: true })
            .eq('student_id', profile.id),
        ]);

      if (certError) throw certError;
      if (winError) throw winError;

      const total = (certCount || 0) + (winCount || 0);
      setCertificateCount(total);
    } catch (error) {
      console.error('Error loading certificate count:', error);
    }
  };

  useEffect(() => {
    if (!profile) return;

    const certChannel = supabase
      .channel('public:certificates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'certificates', filter: `student_id=eq.${profile.id}` }, () => {
        loadCertificateCount();
      })
      .subscribe();

    const winChannel = supabase
      .channel('public:winning_certificates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'winning_certificates', filter: `student_id=eq.${profile.id}` }, () => {
        loadCertificateCount();
      })
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(certChannel);
        supabase.removeChannel(winChannel);
      } catch (err) {
        // ignore
      }
    };
  }, [profile]);

  const loadMyCertificates = async () => {
    if (!profile) return;
    try {
      const [certResp, winResp] = await Promise.all([
        supabase
          .from('certificates')
          .select('*, event:events(id, title, event_date)')
          .eq('student_id', profile.id),
        supabase
          .from('winning_certificates')
          .select('*, event:events(id, title, event_date), student:profiles!winning_certificates_student_id_fkey(full_name)')
          .eq('student_id', profile.id),
      ]);

      if (certResp.error) throw certResp.error;
      if (winResp.error) throw winResp.error;

      const certs = (certResp.data || []).map((c: any) => ({
        id: c.id,
        type: 'participation' as const,
        eventId: c.event?.id,
        eventTitle: c.event?.title || '',
        eventDate: c.event?.event_date || '',
        certificateCode: c.certificate_code || null,
        certificateUrl: c.certificate_url || null,
        email_sent: c.email_sent || false,
      }));

      const wins = (winResp.data || []).map((c: any) => ({
        id: c.id,
        type: 'winning' as const,
        eventId: c.event?.id,
        eventTitle: c.event?.title || '',
        eventDate: c.event?.event_date || '',
        certificateCode: c.certificate_code || null,
        certificateUrl: c.certificate_url || null,
        awardType: c.award_type || null,
        email_sent: c.email_sent || false,
      }));

      setMyCertificates([...certs, ...wins]);
    } catch (error) {
      console.error('Error loading certificates:', error);
    }
  };

  useEffect(() => {
    if (!profile) return;
    loadMyCertificates();
  }, [profile]);

  useEffect(() => {
    if (!profile) return;
    const certChannel = supabase
      .channel('public:certificates-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'certificates', filter: `student_id=eq.${profile.id}` }, () => {
        loadMyCertificates();
        loadCertificateCount();
      })
      .subscribe();

    const winChannel2 = supabase
      .channel('public:winning_certificates-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'winning_certificates', filter: `student_id=eq.${profile.id}` }, () => {
        loadMyCertificates();
        loadCertificateCount();
      })
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(certChannel);
        supabase.removeChannel(winChannel2);
      } catch (err) {}
    };
  }, [profile]);

  const [previewCertificate, setPreviewCertificate] = useState<null | (typeof myCertificates)[0]>(null);
  const printRef = useRef<HTMLDivElement | null>(null);

  const handlePrint = () => {
    if (!printRef.current) return;
    const printWindow = window.open('', '_blank', 'noopener,noreferrer');
    if (!printWindow) return;
    printWindow.document.open();
    printWindow.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Certificate</title><link rel="stylesheet" href="/index.css"></head><body style="padding:20px;">${printRef.current!.innerHTML}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 500);
  };

  const downloadCertificatePNG = async () => {
    if (!printRef.current) return;
    const canvas = await html2canvas(printRef.current);
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${previewCertificate?.eventTitle || 'certificate'}.png`;
    a.click();
  };

  const downloadCertificatePDF = async () => {
    if (!printRef.current) return;
    const canvas = await html2canvas(printRef.current);
    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF({ orientation: 'landscape' });
    const imgProps = pdf.getImageProperties(imgData);
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;
    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
    pdf.save(`${previewCertificate?.eventTitle || 'certificate'}.pdf`);
  };

  const resendCertificateEmail = async (cert: (typeof myCertificates)[0]) => {
    try {
      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-certificate-email`;
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          studentEmail: profile?.email || '',
          studentName: profile?.full_name || '',
          eventTitle: cert.eventTitle,
          eventDate: cert.eventDate,
          eventLocation: '',
          certificateCode: cert.certificateCode,
          awardType: cert.awardType,
          certificateUrl: cert.certificateUrl || null,
        }),
      });
      if (response.ok) {
        // set email_sent flag in certificates
        await supabase.from('certificates').update({ email_sent: true }).eq('id', cert.id);
        setMyCertificates((prev) => prev.map((c) => (c.id === cert.id ? { ...c, email_sent: true } : c)));
      } else {
        console.warn('Resend failed:', await response.text());
      }
    } catch (err) {
      console.error('Error resending certificate:', err);
    }
  };

  const resendRegistrationEmail = async (registrationId: string) => {
    if (!profile) return;
    try {
      const { data: reg, error: regErr } = await supabase.from('registrations').select('*, event:events(*)').eq('id', registrationId).maybeSingle();
      if (regErr || !reg) throw regErr || new Error('Registration not found');

      const referenceCode = reg.reference_code;
      let qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(referenceCode)}`;
      try {
        // check if uploaded to storage
        const { data: pu } = supabase.storage.from('qrcodes').getPublicUrl(`${reg.id}.png`);
        if (pu?.publicUrl) qrUrl = pu.publicUrl;
      } catch (err) {}

      const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-registration-email`;
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          studentEmail: profile.email,
          studentName: profile.full_name,
          eventTitle: reg.event?.title,
          eventDate: new Date(reg.event?.event_date || '').toLocaleString(),
          eventLocation: reg.event?.location || '',
          referenceCode,
          qrUrl,
        }),
      });
      if (response.ok) {
        await supabase.from('registrations').update({ email_sent: true }).eq('id', registrationId);
        loadMyRegistrations();
      } else {
        console.warn('Resend registration email failed', await response.text());
      }
    } catch (err) {
      console.error('Error resending registration email:', err);
    }
  };

  const downloadCertPNGImmediate = async (cert: (typeof myCertificates)[0]) => {
    setPreviewCertificate(cert);
    await new Promise((res) => setTimeout(res, 300));
    await downloadCertificatePNG();
  };

  const downloadCertPDFImmediate = async (cert: (typeof myCertificates)[0]) => {
    setPreviewCertificate(cert);
    await new Promise((res) => setTimeout(res, 300));
    await downloadCertificatePDF();
  };

  const handleRegister = async (eventId: string) => {
    if (!profile) return;

    try {
      const referenceCode = `REF-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;

      const { data: registration, error: insertError } = await supabase
        .from('registrations')
        .insert({
          event_id: eventId,
          student_id: profile.id,
          status: 'registered',
          reference_code: referenceCode,
        })
        .select()
        .single();

      if (insertError) throw insertError;

      const event = events.find((e) => e.id === eventId);
      let eventDate = '';
      if (event) {
        eventDate = new Date(event.event_date).toLocaleDateString('en-US', {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      }

      loadMyRegistrations();
      setSelectedEvent(null);

      let qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(referenceCode)}`;

      // If the function responded successfully, try to mark email_sent on the registration
      try {
        // also try to save the QR to storage so we can attach / link it in the email
        try {
          const qrResp = await fetch(qrCodeUrl);
          const qrBlob = await qrResp.blob();
          const file = new File([qrBlob], `${registration.id}.png`, { type: 'image/png' });
          const path = `${registration.id}.png`;
          const { error: qrUploadErr } = await supabase.storage.from('qrcodes').upload(path, file, { upsert: true });
          if (!qrUploadErr) {
            const { data: pu } = supabase.storage.from('qrcodes').getPublicUrl(path);
            if (pu && pu.publicUrl) {
              // override qrCodeUrl to storage public URL for reliable email delivery
              qrCodeUrl = pu.publicUrl;
            }
          }
        } catch (err) {
          console.warn('Failed to upload QR to storage:', err);
        }
        const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-registration-email`;
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            studentEmail: profile.email,
            studentName: profile.full_name,
            eventTitle: event?.title,
            eventDate,
            eventLocation: event?.location,
            referenceCode,
            qrUrl: qrCodeUrl,
          }),
        });

        const text = await response.text();
        if (response.ok) {
          await supabase
            .from('registrations')
            .update({ email_sent: true })
            .eq('id', registration.id);
        } else {
          console.warn('Registration email function returned non-OK:', response.status, text);
        }
      } catch (emailError) {
        console.warn('Email sending failed, but registration succeeded:', emailError);
      }

      setRegistrationSuccess({ referenceCode, qrCodeUrl, eventTitle: event?.title || '', studentEmail: profile.email });
    } catch (error) {
      console.error('Error registering:', error);
      alert('Failed to register. You may already be registered.');
    }
  };

  const isRegistered = (eventId: string) => {
    return myRegistrations.some((reg) => reg.event_id === eventId && reg.status !== 'cancelled');
  };

  const findRegistration = (eventId: string) => myRegistrations.find((r) => r.event_id === eventId && r.status !== 'cancelled');

  const handleUnregister = async (eventId: string) => {
    if (!profile) return;
    try {
      const { data: reg, error: fetchErr } = await supabase
        .from('registrations')
        .select('*')
        .eq('student_id', profile.id)
        .eq('event_id', eventId)
        .single();
      if (fetchErr || !reg) {
        console.warn('No registration found to unregister', fetchErr);
        return;
      }

      const { error: updateErr } = await supabase
        .from('registrations')
        .update({ status: 'cancelled' })
        .eq('id', reg.id);
      if (updateErr) throw updateErr;
      loadMyRegistrations();
      // Optionally update certificate count or UI state
      loadCertificateCount();
    } catch (err) {
      console.error('Failed to unregister:', err);
      alert('Failed to unregister from event');
    }
  };

  const filteredEvents = events.filter((event) => {
    if (filter === 'registered') {
      return isRegistered(event.id);
    }
    if (filter === 'upcoming') {
      return new Date(event.event_date) > new Date();
    }
    if (filter === 'not_registered') {
      return !isRegistered(event.id);
    }
    return true;
  });

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">Discover Events</h2>
          <p className="text-gray-600">Browse and register for upcoming college activities</p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Total Events</p>
                <p className="text-2xl font-bold text-gray-900">{events.length}</p>
              </div>
              <Calendar className="w-10 h-10 text-blue-600" />
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">My Registrations</p>
                <p className="text-2xl font-bold text-gray-900">{myRegistrations.filter((r) => r.status !== 'cancelled').length}</p>
              </div>
              <BookOpen className="w-10 h-10 text-green-600" />
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Attended</p>
                <p className="text-2xl font-bold text-gray-900">
                  {myRegistrations.filter((r) => r.status === 'attended').length}
                </p>
              </div>
              <Users className="w-10 h-10 text-cyan-600" />
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Certificates</p>
                <p className="text-2xl font-bold text-gray-900">{certificateCount}</p>
              </div>
              <Award className="w-10 h-10 text-yellow-600" />
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-4 mb-6">
          <Filter className="w-5 h-5 text-gray-400" />
          <div className="flex space-x-2">
            <button
              onClick={() => setFilter('all')}
              className={`px-4 py-2 rounded-lg font-medium transition ${
                filter === 'all'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              All Events
            </button>
            <button
              onClick={() => setFilter('upcoming')}
              className={`px-4 py-2 rounded-lg font-medium transition ${
                filter === 'upcoming'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              Upcoming
            </button>
            <button
              onClick={() => setFilter('registered')}
              className={`px-4 py-2 rounded-lg font-medium transition ${
                filter === 'registered'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              My Events
            </button>
            <button
              onClick={() => setFilter('not_registered')}
              className={`px-4 py-2 rounded-lg font-medium transition ${
                filter === 'not_registered'
                  ? 'bg-blue-600 text-white'
                  : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              Available
            </button>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="bg-white rounded-xl p-12 text-center">
            <Bell className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No events found</h3>
            <p className="text-gray-600">Check back later for new events</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredEvents.map((event) => (
              <div
                key={event.id}
                className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden hover:shadow-md transition cursor-pointer"
                onClick={() => setSelectedEvent(event)}
              >
                <div className="h-40 bg-gradient-to-br from-blue-500 to-cyan-500"></div>
                <div className="p-6">
                  <div className="flex items-start justify-between mb-3">
                    <h3 className="text-lg font-bold text-gray-900 line-clamp-2">
                      {event.title}
                    </h3>
                    {event.event_type && (
                      <span className="px-2 py-1 bg-blue-50 text-blue-700 text-xs font-medium rounded-full capitalize">
                        {event.event_type}
                      </span>
                    )}
                  </div>

                  <p className="text-gray-600 text-sm mb-4 line-clamp-2">
                    {event.description}
                  </p>

                  <div className="space-y-2 text-sm text-gray-600">
                    <div className="flex items-center">
                      <Calendar className="w-4 h-4 mr-2 text-gray-400" />
                      {formatDate(event.event_date)}
                    </div>
                    <div className="flex items-center">
                      <MapPin className="w-4 h-4 mr-2 text-gray-400" />
                      {event.location}
                    </div>
                    {event.capacity && (
                      <div className="flex items-center">
                        <Users className="w-4 h-4 mr-2 text-gray-400" />
                        Capacity: {event.capacity}
                      </div>
                    )}
                  </div>

                  {isRegistered(event.id) ? (
                    <div className="mt-4 flex items-center space-x-2">
                      <div className="px-3 py-2 bg-green-50 text-green-700 text-center rounded-lg font-medium">Registered</div>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (!confirm('Are you sure you want to unregister from this event?')) return;
                          await handleUnregister(event.id);
                        }}
                        className="px-3 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700 transition"
                      >
                        Unregister
                      </button>
                      <button
                        onClick={async (e) => {
                          e.stopPropagation();
                          const reg = findRegistration(event.id);
                          if (!reg) return;
                          await resendRegistrationEmail(reg.id);
                        }}
                        className="px-3 py-2 bg-gray-200 text-gray-700 rounded-lg text-sm hover:bg-gray-300 transition"
                      >
                        Resend Email
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRegister(event.id);
                      }}
                      className="mt-4 w-full px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition"
                    >
                      Register Now
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Attended events & Certificates */}
        <div className="mt-12">
          <h3 className="text-xl font-semibold text-gray-900 mb-4">Attended Events & Certificates</h3>
          {myRegistrations.filter((r) => r.status === 'attended').length === 0 ? (
            <div className="bg-white rounded-xl p-6 text-center text-gray-600">You have not attended any events yet</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myRegistrations
                .filter((r) => r.status === 'attended')
                .map((r) => {
                  const event = events.find((e) => e.id === r.event_id);
                  const cert = myCertificates.find((c) => c.eventId === r.event_id);
                  return (
                    <div key={r.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-200 flex items-center justify-between">
                      <div>
                        <div className="text-md font-medium text-gray-900">{event?.title || 'Event'}</div>
                        <div className="text-sm text-gray-600">{event ? formatDate(event.event_date) : ''}</div>
                      </div>
                      <div className="flex items-center space-x-2">
                        {cert ? (
                          <>
                            <button
                              onClick={() => setPreviewCertificate(cert)}
                              className="px-4 py-2 bg-blue-600 text-white rounded-lg"
                            >
                              View Certificate
                            </button>
                            {cert.email_sent ? (
                              <span className="text-sm text-green-600 ml-2">Email sent</span>
                            ) : (
                              <button
                                onClick={() => resendCertificateEmail(cert)}
                                className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md ml-2"
                              >
                                Resend
                              </button>
                            )}
                          </>
                        ) : (
                          <div className="px-4 py-2 text-sm text-gray-500">Certificate not yet issued</div>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        <div className="mt-8">
          <h3 className="text-xl font-semibold text-gray-900 mb-4">My Registered Events</h3>
          {myRegistrations.filter((r) => r.status !== 'cancelled').length === 0 ? (
            <div className="bg-white rounded-xl p-6 text-center text-gray-600">You are not registered for any events</div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {myRegistrations
                .filter((r) => r.status !== 'cancelled')
                .map((r) => {
                  const event = events.find((e) => e.id === r.event_id);
                  return (
                    <div key={r.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-200 flex items-center justify-between">
                      <div>
                        <div className="text-md font-medium text-gray-900">{event?.title || 'Event'}</div>
                        <div className="text-sm text-gray-600">{event ? formatDate(event.event_date) : ''}</div>
                      </div>
                      <div className="flex items-center space-x-2">
                        {r.status === 'attended' ? (
                          <span className="text-sm text-gray-500">Attended</span>
                        ) : (
                          <button
                            onClick={async () => {
                              if (!confirm('Are you sure you want to unregister from this event?')) return;
                              await handleUnregister(r.event_id);
                            }}
                            className="px-3 py-1 bg-red-600 text-white rounded-md text-sm"
                          >
                            Unregister
                          </button>
                        )}
                        <button
                          onClick={async () => {
                            // find reg
                            const registration = myRegistrations.find((reg) => reg.event_id === r.event_id && reg.status !== 'cancelled');
                            if (!registration) return;
                            await resendRegistrationEmail(registration.id);
                          }}
                          className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md text-sm"
                        >
                          Resend Email
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        <div className="mt-8">
          <h3 className="text-xl font-semibold text-gray-900 mb-4">My Certificates</h3>
          {myCertificates.length === 0 ? (
            <div className="bg-white rounded-xl p-6 text-center text-gray-600">No certificates yet</div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {myCertificates.map((c) => (
                <div key={c.id} className="bg-white rounded-xl p-4 shadow-sm border border-gray-200 flex items-center justify-between">
                  <div>
                    <div className="text-md font-medium text-gray-900">{c.eventTitle}</div>
                    <div className="text-sm text-gray-600">{formatDate(c.eventDate)}</div>
                    <div className="text-xs text-gray-500">{c.type === 'winning' ? `Award: ${c.awardType}` : 'Participation Certificate'}</div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => setPreviewCertificate(c)}
                      className="px-3 py-1 bg-blue-600 text-white rounded-md text-sm"
                    >
                      View
                    </button>
                    <button
                      onClick={() => downloadCertPNGImmediate(c)}
                      className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md text-sm"
                    >
                      PNG
                    </button>
                    <button
                      onClick={() => downloadCertPDFImmediate(c)}
                      className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md text-sm"
                    >
                      PDF
                    </button>
                      {c.certificateUrl && (
                        <a
                          href={c.certificateUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md text-sm"
                        >
                          Open
                        </a>
                      )}
                    {c.email_sent ? (
                      <span className="text-sm text-green-600 ml-2">Email sent</span>
                    ) : (
                      <button
                        onClick={() => resendCertificateEmail(c)}
                        className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md text-sm ml-2"
                      >
                        Resend
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {selectedEvent && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={() => setSelectedEvent(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-48 bg-gradient-to-br from-blue-500 to-cyan-500"></div>
            <div className="p-8">
              <div className="flex items-start justify-between mb-4">
                <h2 className="text-2xl font-bold text-gray-900">{selectedEvent.title}</h2>
                {selectedEvent.event_type && (
                  <span className="px-3 py-1 bg-blue-50 text-blue-700 text-sm font-medium rounded-full capitalize">
                    {selectedEvent.event_type}
                  </span>
                )}
              </div>

              <div className="space-y-4 mb-6">
                <div className="flex items-start">
                  <Calendar className="w-5 h-5 mr-3 text-gray-400 mt-0.5" />
                  <div>
                    <p className="font-medium text-gray-900">Event Date</p>
                    <p className="text-gray-600">{formatDate(selectedEvent.event_date)}</p>
                  </div>
                </div>

                <div className="flex items-start">
                  <MapPin className="w-5 h-5 mr-3 text-gray-400 mt-0.5" />
                  <div>
                    <p className="font-medium text-gray-900">Location</p>
                    <p className="text-gray-600">{selectedEvent.location}</p>
                  </div>
                </div>

                {selectedEvent.capacity && (
                  <div className="flex items-start">
                    <Users className="w-5 h-5 mr-3 text-gray-400 mt-0.5" />
                    <div>
                      <p className="font-medium text-gray-900">Capacity</p>
                      <p className="text-gray-600">{selectedEvent.capacity} participants</p>
                    </div>
                  </div>
                )}

                {selectedEvent.registration_deadline && (
                  <div className="flex items-start">
                    <Clock className="w-5 h-5 mr-3 text-gray-400 mt-0.5" />
                    <div>
                      <p className="font-medium text-gray-900">Registration Deadline</p>
                      <p className="text-gray-600">
                        {formatDate(selectedEvent.registration_deadline)}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {selectedEvent.description && (
                <div className="mb-6">
                  <h3 className="font-medium text-gray-900 mb-2">Description</h3>
                  <p className="text-gray-600">{selectedEvent.description}</p>
                </div>
              )}

              {selectedEvent.requirements && (
                <div className="mb-6">
                  <h3 className="font-medium text-gray-900 mb-2">Requirements</h3>
                  <p className="text-gray-600">{selectedEvent.requirements}</p>
                </div>
              )}

              <div className="flex space-x-3">
                <button
                  onClick={() => setSelectedEvent(null)}
                  className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50 transition"
                >
                  Close
                </button>
                {!isRegistered(selectedEvent.id) && (
                  <button
                    onClick={() => handleRegister(selectedEvent.id)}
                    className="flex-1 px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition"
                  >
                    Register Now
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {previewCertificate && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={() => setPreviewCertificate(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-gray-900 mb-2">Certificate</h3>
            <div ref={printRef} className="mb-4">
              <CertificateTemplate
                type={previewCertificate.type === 'winning' ? 'winning' : 'participation'}
                awardType={previewCertificate.awardType as any}
                studentName={profile?.full_name || ''}
                eventTitle={previewCertificate.eventTitle}
                eventDate={previewCertificate.eventDate}
                certificateCode={previewCertificate.certificateCode || ''}
              />
            </div>

            <div className="flex justify-between items-center">
              <div className="flex items-center space-x-2">
                <button
                  onClick={downloadCertificatePNG}
                  className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md"
                >
                  Download PNG
                </button>
                <button
                  onClick={downloadCertificatePDF}
                  className="px-3 py-1 bg-gray-200 text-gray-700 rounded-md"
                >
                  Download PDF
                </button>
                <button
                  onClick={() => previewCertificate && resendCertificateEmail(previewCertificate)}
                  className="px-3 py-1 bg-blue-600 text-white rounded-md"
                >
                  Resend Email
                </button>
              </div>
              <div className="flex justify-end space-x-3">
                <button
                  onClick={() => setPreviewCertificate(null)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
                >
                  Close
                </button>
                <button
                  onClick={handlePrint}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg"
                >
                  Print
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {registrationSuccess && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={() => setRegistrationSuccess(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold text-gray-900 mb-2">Registration Confirmed</h3>
            <p className="text-sm text-gray-600 mb-4">We've recorded your registration and sent a confirmation email (if configured).</p>

            <div className="flex flex-col items-center mb-4">
              <img src={registrationSuccess.qrCodeUrl} alt="QR Code" className="w-48 h-48 border rounded-md" />
              <p className="mt-3 text-sm text-gray-600">Scan this at event check-in</p>
            </div>

            <div className="mb-4">
              <p className="text-sm text-gray-600">Reference Code</p>
              <div className="flex items-center justify-between mt-1">
                <p className="font-mono font-bold text-gray-900">{registrationSuccess.referenceCode}</p>
                <button
                  onClick={() => navigator.clipboard.writeText(registrationSuccess.referenceCode)}
                  className="ml-3 px-3 py-1 bg-blue-600 text-white rounded-md text-sm"
                >
                  Copy
                </button>
              </div>
            </div>

            <div className="flex justify-end space-x-3">
              <button
                onClick={() => setRegistrationSuccess(null)}
                className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
