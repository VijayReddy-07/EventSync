import { useEffect, useState } from 'react';
import { supabase, Event, Registration } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { Users, Scan, Trophy, Award, CheckCircle, XCircle, Download } from 'lucide-react';
import QRScanner from './QRScanner';
import CertificateTemplate from './CertificateTemplate';
import html2canvas from 'html2canvas';
import { createRoot } from 'react-dom/client';

interface ParticipantManagerProps {
  event: Event;
  onClose: () => void;
}

interface ExtendedRegistration extends Registration {
  student_name: string;
  student_email: string;
  student_id_number: string;
}

export default function EnhancedParticipantManager({ event, onClose }: ParticipantManagerProps) {
  const [registrations, setRegistrations] = useState<ExtendedRegistration[]>([]);
  const [winningCertificates, setWinningCertificates] = useState<
    Record<string, { awardType: string; code: string }>
  >({});
  const [participationCertificates, setParticipationCertificates] = useState<
    Record<string, { id: string; code: string; email_sent?: boolean }>
  >({});
  const [loading, setLoading] = useState(true);
  const [showScanner, setShowScanner] = useState(false);
  const [awardingStudent, setAwardingStudent] = useState<string | null>(null);
  const [selectedAward, setSelectedAward] = useState<'first' | 'second' | 'third' | 'winner'>(
    'winner'
  );
  const [previewCert, setPreviewCert] = useState<{
    type: 'participation' | 'winning';
    student: ExtendedRegistration;
    awardType?: 'first' | 'second' | 'third' | 'winner';
  } | null>(null);
  const { profile } = useAuth();
  const isOwner = (event?.coordinator_id || '') === profile?.id;

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const { data: regData, error: regError } = await supabase
        .from('registrations')
        .select(
          `
          *,
          student:profiles!registrations_student_id_fkey(full_name, email, student_id)
        `
        )
        .eq('event_id', event.id)
        .order('registration_date', { ascending: false });

      if (regError) throw regError;

      const formattedRegs =
        regData?.map((reg: any) => ({
          ...reg,
          student_name: reg.student.full_name,
          student_email: reg.student.email,
          student_id_number: reg.student.student_id || 'N/A',
        })) || [];

      setRegistrations(formattedRegs);

      const { data: winData, error: winError } = await supabase
        .from('winning_certificates')
        .select('*')
        .eq('event_id', event.id);

      if (winError) throw winError;

      const winMap: Record<string, { awardType: string; code: string }> = {};
      winData?.forEach((cert: any) => {
        winMap[cert.student_id] = { awardType: cert.award_type, code: cert.certificate_code };
      });
      setWinningCertificates(winMap);

      // Load participation certificates for this event
      try {
        const { data: partData, error: partErr } = await supabase
          .from('certificates')
          .select('*')
          .eq('event_id', event.id);
        if (partErr) throw partErr;
        const partMap: Record<string, { id: string; code: string; email_sent?: boolean }> = {};
        (partData || []).forEach((c: any) => {
          if (c.student_id) partMap[c.student_id] = { id: c.id, code: c.certificate_code, email_sent: c.email_sent || false };
        });
        setParticipationCertificates(partMap);
      } catch (err) {
        console.warn('Error loading participation certificates:', err);
      }
    } catch (error) {
      console.error('Error loading data:', error);
    } finally {
      setLoading(false);
    }
  };

  const markAttendance = async (registrationId: string, attended: boolean) => {
    if (!isOwner) {
      alert('Only the event owner can mark attendance.');
      return;
    }
    try {
      const { error } = await supabase
        .from('registrations')
        .update({
          status: attended ? 'attended' : 'registered',
          attendance_marked: true,
        })
        .eq('id', registrationId);

      if (error) throw error;
      await loadData();
    } catch (error) {
      console.error('Error marking attendance:', error);
    }
  };

  const awardWinningCertificate = async (studentId: string, studentName: string) => {
    if (!isOwner) {
      alert('Only the event owner can award certificates.');
      return;
    }
    try {
      const certificateCode = `WIN-${event.id.slice(0, 8)}-${studentId.slice(0, 8)}-${Date.now()}`;
      const { data: winData, error } = await supabase.from('winning_certificates').insert({
        event_id: event.id,
        student_id: studentId,
        award_type: selectedAward,
        certificate_code: certificateCode,
      }).select().single();

      if (error) throw error;

      await loadData();
      setAwardingStudent(null);
      alert(`${selectedAward.toUpperCase()} place award given to ${studentName}!`);
      // Also insert into the general certificates table so student dashboard reflects it
      let certId: string | null = null;
      let certificateUrl: string | null = null;
      try {
        const { data: certData, error: certError } = await supabase.from('certificates').insert({
          event_id: event.id,
          student_id: studentId,
          certificate_url: null,
          issued_date: new Date().toISOString(),
          certificate_code: certificateCode,
        }).select().single();
        if (certData) {
          certId = certData.id;
          try {
            // Generate certificate image, upload to Supabase Storage and update certificate_url
            const path = `${event.id}/${certData.id}.png`;
            const container = document.createElement('div');
            container.style.position = 'absolute';
            container.style.left = '-9999px';
            container.style.top = '-9999px';
            document.body.appendChild(container);
            const root = createRoot(container);
            root.render(
              <div style={{ background: 'white', padding: 0 }}>
                <CertificateTemplate
                  type={'winning'}
                  awardType={selectedAward}
                  studentName={studentName}
                  eventTitle={event.title}
                  eventDate={formatDate(event.event_date)}
                  certificateCode={certificateCode}
                />
              </div>
            );
            await new Promise((res) => setTimeout(res, 200));
            const canvas = await html2canvas(container);
            const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
            root.unmount();
            container.remove();
            if (blob) {
              const file = new File([blob], `${certData.id}.png`, { type: 'image/png' });
              const { error: uploadErr } = await supabase.storage.from('certificates').upload(path, file, { upsert: true });
              if (uploadErr) throw uploadErr;
              const { data: pu } = supabase.storage.from('certificates').getPublicUrl(path);
              certificateUrl = pu?.publicUrl || null;
              if (certificateUrl) {
                await supabase.from('certificates').update({ certificate_url: certificateUrl }).eq('id', certData.id);
              }
            }
          } catch (err) {
            console.warn('Failed to upload certificate image:', err);
          }
        }
        if (certError) console.warn('Failed to insert certificate record:', certError);
      } catch (err) {
        console.warn('Failed to insert certificate record:', err);
      }

      // Try to send certificate email via Supabase function
      try {
        const reg = registrations.find((r) => r.student_id === studentId);
        const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-certificate-email`;
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            studentEmail: reg?.student_email || '',
            studentName: studentName,
            eventTitle: event.title,
            eventDate: event.event_date,
            eventLocation: event.location,
            certificateCode,
            awardType: selectedAward,
            certificateUrl,
          }),
        });

        if (response.ok) {
          try {
            if (winData?.id) {
              await supabase.from('winning_certificates').update({ email_sent: true }).eq('id', winData.id);
            }
            if (certId) {
              await supabase.from('certificates').update({ email_sent: true }).eq('id', certId);
            }
          } catch (err) {
            console.warn('Failed to update email_sent:', err);
          }
        } else {
          console.warn('Certificate email failed:', await response.text());
        }
      } catch (emailErr) {
        console.warn('Certificate email error:', emailErr);
      }
    } catch (error) {
      console.error('Error awarding certificate:', error);
      alert('Failed to award certificate');
    }
  };

  const issueParticipationCertificate = async (studentId: string, studentName: string) => {
    if (!isOwner) {
      alert('Only the event owner can issue participation certificates.');
      return;
    }
    try {
      // check if already exists
      const { data: existing, error: existingErr } = await supabase
        .from('certificates')
        .select('*')
        .eq('event_id', event.id)
        .eq('student_id', studentId)
        .maybeSingle();
      if (existingErr) throw existingErr;
      if (existing) {
        setParticipationCertificates((prev) => ({ ...prev, [studentId]: { id: existing.id, code: existing.certificate_code, email_sent: existing.email_sent || false } }));
        alert('Participation certificate already issued');
        return;
      }

      const certificateCode = `PART-${event.id.slice(0, 8)}-${studentId.slice(0, 8)}-${Date.now()}`;
      const { data: certData, error: certErr } = await supabase.from('certificates').insert({
        event_id: event.id,
        student_id: studentId,
        certificate_url: null,
        issued_date: new Date().toISOString(),
        certificate_code: certificateCode,
      }).select().single();
      if (certErr) throw certErr;

      let certificateUrl: string | null = null;
      // Generate and upload certificate image
      try {
        if (certData?.id) {
            const path = `${event.id}/${certData.id}.png`;
          const container = document.createElement('div');
          container.style.position = 'absolute';
          container.style.left = '-9999px';
          container.style.top = '-9999px';
          document.body.appendChild(container);
          const root = createRoot(container);
          root.render(
            <div style={{ background: 'white', padding: 0 }}>
              <CertificateTemplate
                type={'participation'}
                studentName={studentName}
                eventTitle={event.title}
                eventDate={formatDate(event.event_date)}
                certificateCode={certificateCode}
              />
            </div>
          );
          await new Promise((res) => setTimeout(res, 200));
          const canvas = await html2canvas(container);
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
          root.unmount();
          container.remove();
          if (blob) {
            const file = new File([blob], `${certData.id}.png`, { type: 'image/png' });
            const { error: uploadErr } = await supabase.storage.from('certificates').upload(path, file, { upsert: true });
            if (uploadErr) throw uploadErr;
            const { data: pu } = supabase.storage.from('certificates').getPublicUrl(path);
            certificateUrl = pu?.publicUrl || null;
            if (certificateUrl) {
              await supabase.from('certificates').update({ certificate_url: certificateUrl }).eq('id', certData.id);
            }
          }
        }
      } catch (err) {
        console.warn('Failed to upload participation certificate image:', err);
      }

      // Try to send certificate email via Supabase function
      try {
        const reg = registrations.find((r) => r.student_id === studentId);
        const apiUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-certificate-email`;
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            studentEmail: reg?.student_email || '',
            studentName: studentName,
            eventTitle: event.title,
            eventDate: event.event_date,
            eventLocation: event.location,
            certificateCode,
            awardType: null,
            certificateUrl,
          }),
        });

        if (response.ok) {
          try {
            await supabase.from('certificates').update({ email_sent: true }).eq('id', certData.id);
          } catch (err) {
            console.warn('Failed to update email_sent for participation certificate:', err);
          }
        }
      } catch (emailErr) {
        console.warn('Participation certificate email error:', emailErr);
      }

      setParticipationCertificates((prev) => ({ ...prev, [studentId]: { id: certData.id, code: certificateCode, email_sent: true } }));
      alert('Participation certificate issued and email queued (if configured)');
      await loadData();
    } catch (err) {
      console.error('Error issuing participation certificate:', err);
      alert('Failed to issue participation certificate');
    }
  };

  const stats = {
    total: registrations.length,
    attended: registrations.filter((r) => r.status === 'attended').length,
    registered: registrations.filter((r) => r.status === 'registered').length,
    winning: Object.keys(winningCertificates).length,
  };

  const exportEventCSV = async (isAttended: boolean) => {
    try {
      let query = supabase
        .from('registrations')
        .select('*, student:profiles!registrations_student_id_fkey(full_name, email, student_id)')
        .eq('event_id', event.id);
      if (isAttended) {
        query = query.eq('status', 'attended');
      } else {
        query = query.eq('status', 'registered');
      }
      const { data, error } = await query;
      if (error) throw error;

      const rows = [['Name', 'Email', 'Student ID', 'Reference Code', 'Status', 'Registration Date']];
      (data || []).forEach((r: any) => {
        rows.push([
          r.student?.full_name || '',
          r.student?.email || r.student_email || '',
          r.student?.student_id || r.student_id || '',
          r.reference_code || '',
          r.status || '',
          r.registration_date || '',
        ]);
      });
      const csvContent = rows.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${isAttended ? 'attended' : 'not_attended'}_${event.id}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export CSV', err);
      alert('Failed to export CSV');
    }
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading) {
    return (
      <div
        className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl p-8"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-6xl w-full max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Participant Management</h2>
              <p className="text-gray-600 mt-1">{event.title}</p>
              {!isOwner && (
                <div className="mt-1 inline-block px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded">Read-only view</div>
              )}
            </div>
            <Users className="w-10 h-10 text-blue-600" />
          </div>

          <div className="grid grid-cols-4 gap-4 mb-6">
            <div className="bg-blue-50 rounded-lg p-4">
              <p className="text-sm text-blue-600 mb-1">Total Registrations</p>
              <p className="text-2xl font-bold text-blue-900">{stats.total}</p>
            </div>
            <div className="bg-green-50 rounded-lg p-4">
              <p className="text-sm text-green-600 mb-1">Attended</p>
              <p className="text-2xl font-bold text-green-900">{stats.attended}</p>
            </div>
            <div className="bg-yellow-50 rounded-lg p-4">
              <p className="text-sm text-yellow-600 mb-1">Registered</p>
              <p className="text-2xl font-bold text-yellow-900">{stats.registered}</p>
            </div>
            <div className="bg-purple-50 rounded-lg p-4">
              <p className="text-sm text-purple-600 mb-1">Awards</p>
              <p className="text-2xl font-bold text-purple-900">{stats.winning}</p>
            </div>
          </div>

          <div className="flex space-x-2 mb-6">
            <button
              onClick={() => isOwner && setShowScanner(true)}
              className={`${isOwner ? 'flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition' : 'flex items-center space-x-2 px-4 py-2 bg-gray-200 text-gray-500 rounded-lg cursor-not-allowed'}`}
              disabled={!isOwner}
              title={!isOwner ? 'Only event owner can use QR Scanner' : 'Open QR Scanner'}
            >
              <Scan className="w-4 h-4" />
              <span>QR Scanner</span>
            </button>
            <button
              onClick={() => exportEventCSV(true)}
              className="flex items-center px-4 py-2 bg-green-100 text-green-700 rounded-lg font-medium hover:bg-green-200 transition"
              title="Export attended list"
            >
              Export Attended
            </button>
            <button
              onClick={() => exportEventCSV(false)}
              className="flex items-center px-4 py-2 bg-gray-100 text-gray-700 rounded-lg font-medium hover:bg-gray-200 transition"
              title="Export not-attended list"
            >
              Export Not Attended
            </button>
          </div>

          {registrations.length === 0 ? (
            <div className="text-center py-12">
              <Users className="w-12 h-12 text-gray-400 mx-auto mb-4" />
              <p className="text-gray-600">No registrations yet</p>
            </div>
          ) : (
            <div className="border border-gray-200 rounded-xl overflow-hidden">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Student
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      ID
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Status
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Award
                    </th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {registrations.map((reg) => {
                    const awardInfo = winningCertificates[reg.student_id];
                    return (
                      <tr key={reg.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4">
                          <div>
                            <div className="text-sm font-medium text-gray-900">
                              {reg.student_name}
                            </div>
                            <div className="text-sm text-gray-500">{reg.student_email}</div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-600">{reg.student_id_number}</td>
                        <td className="px-6 py-4">
                          <span
                            className={`px-2 py-1 text-xs font-medium rounded-full ${
                              reg.status === 'attended'
                                ? 'bg-green-100 text-green-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {reg.status}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                          {awardInfo ? (
                            <div className="flex items-center space-x-1">
                              <Trophy className="w-4 h-4 text-yellow-600" />
                              <span className="text-xs font-medium text-yellow-700 capitalize">
                                {awardInfo.awardType}
                              </span>
                            </div>
                          ) : (
                            <span className="text-xs text-gray-500">—</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex justify-end space-x-2">
                            {reg.status !== 'attended' && (
                              <button
                                onClick={() => isOwner && markAttendance(reg.id, true)}
                                className={`${isOwner ? 'text-green-600 hover:text-green-900' : 'text-gray-400 cursor-not-allowed'}`}
                                title={!isOwner ? 'Only event owner can change attendance' : 'Mark as attended'}
                                disabled={!isOwner}
                              >
                                <CheckCircle className="w-5 h-5" />
                              </button>
                            )}
                            {reg.status === 'attended' && (
                              <button
                                onClick={() => isOwner && markAttendance(reg.id, false)}
                                className={`${isOwner ? 'text-red-600 hover:text-red-900' : 'text-gray-400 cursor-not-allowed'}`}
                                title={!isOwner ? 'Only event owner can change attendance' : 'Unmark attendance'}
                                disabled={!isOwner}
                              >
                                <XCircle className="w-5 h-5" />
                              </button>
                            )}
                            {reg.status === 'attended' && (
                              <>
                                <button
                                  onClick={() => isOwner && setAwardingStudent(reg.student_id)}
                                  className={`${awardInfo || !isOwner ? 'text-gray-400 cursor-not-allowed' : 'text-purple-600 hover:text-purple-900'}`}
                                  disabled={!!awardInfo || !isOwner}
                                  title={!isOwner ? 'Only event owner can award certificates' : 'Award winning certificate'}
                                >
                                  <Trophy className="w-5 h-5" />
                                </button>
                                <button
                                  onClick={async () => {
                                    if (!isOwner) return;
                                    const student = registrations.find((r) => r.student_id === reg.student_id);
                                    if (!student) return;
                                    await issueParticipationCertificate(reg.student_id, student.student_name);
                                  }}
                                  className={`${participationCertificates[reg.student_id] || !isOwner ? 'text-gray-400 cursor-not-allowed' : 'text-blue-600 hover:text-blue-900'}`}
                                  disabled={!!participationCertificates[reg.student_id] || !isOwner}
                                  title={!isOwner ? 'Only event owner can issue participation certificates' : 'Issue participation certificate'}
                                >
                                  <Download className="w-5 h-5" />
                                </button>
                              </>
                            )}
                            <button
                              onClick={() => {
                                const student = registrations.find(
                                  (r) => r.student_id === reg.student_id
                                );
                                if (student) {
                                  setPreviewCert({
                                    type: 'participation',
                                    student,
                                  });
                                }
                              }}
                              className="text-blue-600 hover:text-blue-900"
                              title="Preview certificate"
                            >
                              <Award className="w-5 h-5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-6 flex justify-end">
            <button
              onClick={onClose}
              className="px-6 py-3 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50 transition"
            >
              Close
            </button>
          </div>
        </div>
      </div>

      {showScanner && (
        <QRScanner
          eventId={event.id}
          onClose={() => setShowScanner(false)}
          onScanned={loadData}
        />
      )}

      {awardingStudent && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
          onClick={() => setAwardingStudent(null)}
        >
          <div
            className="bg-white rounded-2xl p-8 max-w-md w-full"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-xl font-bold text-gray-900 mb-4">Award Winning Certificate</h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Award Type
                </label>
                <select
                  value={selectedAward}
                  onChange={(e) =>
                    setSelectedAward(
                      e.target.value as 'first' | 'second' | 'third' | 'winner'
                    )
                  }
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="winner">Winner</option>
                  <option value="first">1st Place</option>
                  <option value="second">2nd Place</option>
                  <option value="third">3rd Place</option>
                </select>
              </div>

              <div className="flex space-x-3 pt-4">
                <button
                  onClick={() => setAwardingStudent(null)}
                  className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                    onClick={() => {
                      const student = registrations.find((r) => r.student_id === awardingStudent);
                      if (!isOwner) return;
                      if (student) {
                        awardWinningCertificate(awardingStudent, student.student_name);
                      }
                    }}
                    className={`${isOwner ? 'flex-1 px-4 py-2 bg-purple-600 text-white rounded-lg font-medium hover:bg-purple-700' : 'flex-1 px-4 py-2 bg-gray-300 text-gray-600 rounded-lg font-medium cursor-not-allowed'}`}
                    disabled={!isOwner}
                    title={!isOwner ? 'Only event owner can award certificates' : 'Award Certificate'}
                >
                  Award Certificate
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {previewCert && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 overflow-y-auto py-8"
          onClick={() => setPreviewCert(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-5xl w-full max-h-fit"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-gray-200 flex items-center justify-between">
              <h3 className="text-xl font-bold text-gray-900">Certificate Preview</h3>
              <button
                onClick={() => setPreviewCert(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            </div>

            <CertificateTemplate
              type={previewCert.type}
              awardType={previewCert.awardType}
              studentName={previewCert.student.student_name}
              eventTitle={event.title}
              eventDate={formatDate(event.event_date)}
              certificateCode={`CERT-${event.id.slice(0, 8)}`}
            />

            <div className="p-6 border-t border-gray-200 flex justify-end space-x-3">
              <button
                onClick={() => window.print()}
                className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700"
              >
                <Download className="w-4 h-4" />
                <span>Print Certificate</span>
              </button>
              <button
                onClick={() => setPreviewCert(null)}
                className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50"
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
