import { useEffect, useState, useRef } from 'react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import { supabase, Event, Department } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import Header from '../components/Header';
import QRScanner from '../components/QRScanner';
import EnhancedParticipantManager from '../components/EnhancedParticipantManager';
import { Plus, Calendar, Users, BarChart, Edit, Trash2, CheckCircle } from 'lucide-react';
import { EventTypePie, RegistrationsBar, RegistrationLine, ComboChart } from '../components/Charts';

export default function CoordinatorDashboard() {
  const { profile } = useAuth();
  const [events, setEvents] = useState<Event[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<Event | null>(null);
  const [managingParticipants, setManagingParticipants] = useState<Event | null>(null);
  const [showGlobalScanner, setShowGlobalScanner] = useState(false);
  const [scannerEventId, setScannerEventId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'all' | 'mine'>('all');
  const [registrationsByEvent, setRegistrationsByEvent] = useState<{ eventId: string; registered: number; attended: number; name: string }[]>([]);
  const [registrationTimeline, setRegistrationTimeline] = useState<{ date: string; count: number }[]>([]);
  const [timelineRange, setTimelineRange] = useState<'all' | '7' | '30' | '90'>('all');
  const pieRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const lineRef = useRef<HTMLDivElement | null>(null);
  const comboRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!profile) return;
    setLoading(true);
    loadEvents(viewMode);
    loadDepartments();
  }, [viewMode, profile]);

  const loadEvents = async (mode: 'all' | 'mine' = 'all') => {
    if (!profile) return;

    try {
      let query = supabase
        .from('events')
        .select('*')
        .order('created_at', { ascending: false });
      if (mode === 'mine') {
        query = query.eq('coordinator_id', profile.id);
      }
      const { data, error } = await query;

      // If mode is 'mine', filter by coordinator_id
      const filtered = data || [];

      if (error) throw error;
      setEvents(filtered || []);
      // After events are loaded, also refresh the registration stats using filtered events
      loadRegistrationStats(filtered || []);
    } catch (error) {
      console.error('Error loading events:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadRegistrationStats = async (eventsList?: Event[]) => {
    const eventsToUse = eventsList || events;
    try {
      const eventIds = (eventsToUse || []).map((e) => e.id);
      if (eventIds.length === 0) return;

      const { data: regs, error } = await supabase
        .from('registrations')
        .select('id, event_id, status, registration_date');

      if (error) throw error;

      const map: Record<string, { registered: number; attended: number; name: string }> = {};
      eventsToUse.forEach((ev) => (map[ev.id] = { registered: 0, attended: 0, name: ev.title }));
      (regs || []).forEach((r: any) => {
        const row = map[r.event_id];
        if (!row) return;
        if (r.status !== 'cancelled') {
          row.registered += 1;
          if (r.status === 'attended') row.attended += 1;
        }
      });

      setRegistrationsByEvent(Object.keys(map).map((k) => ({ eventId: k, ...map[k] })));

      // Build timeline: group by date across all events
      const dayMap: Record<string, number> = {};
      (regs || []).forEach((r: any) => {
        const date = new Date(r.registration_date).toISOString().slice(0, 10);
        dayMap[date] = (dayMap[date] || 0) + 1;
      });
      const timeline = Object.keys(dayMap)
        .sort()
        .map((d) => ({ date: d, count: dayMap[d] }));
      setRegistrationTimeline(timeline);
    } catch (error) {
      console.error('Error loading registration stats:', error);
    }
  };

  const loadDepartments = async () => {
    try {
      const { data, error } = await supabase
        .from('departments')
        .select('*')
        .order('name');

      if (error) throw error;
      setDepartments(data || []);
    } catch (error) {
      console.error('Error loading departments:', error);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    if (!confirm('Are you sure you want to delete this event?')) return;

    try {
      const { error } = await supabase.from('events').delete().eq('id', eventId);

      if (error) throw error;
      loadEvents();
    } catch (error) {
      console.error('Error deleting event:', error);
      alert('Failed to delete event');
    }
  };

  const handlePublishEvent = async (eventId: string) => {
    try {
      const { error } = await supabase
        .from('events')
        .update({ status: 'published' })
        .eq('id', eventId);

      if (error) throw error;
      loadEvents();
    } catch (error) {
      console.error('Error publishing event:', error);
      alert('Failed to publish event');
    }
  };

  const exportAttendanceCSV = async (eventId: string, isAttended: boolean) => {
    try {
      // Fetch registrations for this event with student profile
      let query = supabase
        .from('registrations')
        .select('*, student:profiles!registrations_student_id_fkey(full_name, email, student_id)')
        .eq('event_id', eventId);

      if (isAttended) {
        query = query.eq('status', 'attended');
      } else {
        // Not attended -> currently registered but not attended
        query = query.eq('status', 'registered');
      }

      const { data, error } = await query;
      if (error) throw error;

      const rows = [
        ['Name', 'Email', 'Student ID', 'Reference Code', 'Status', 'Registration Date'],
      ];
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
      a.download = `${isAttended ? 'attended' : 'not_attended'}_${eventId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to export CSV', error);
      alert('Failed to export CSV');
    }
  };

  const exportAllAttendanceCSV = async (isAttended: boolean) => {
    try {
      const eventIds = events.map((e) => e.id);
      if (eventIds.length === 0) {
        alert('No events to export');
        return;
      }

      let query = supabase
        .from('registrations')
        .select('*, student:profiles!registrations_student_id_fkey(full_name, email, student_id), event:events!registrations_event_id_fkey(title)')
        .in('event_id', eventIds);

      if (isAttended) query = query.eq('status', 'attended');
      else query = query.eq('status', 'registered');

      const { data, error } = await query;
      if (error) throw error;

      const rows = [['Event', 'Name', 'Email', 'Student ID', 'Reference Code', 'Status', 'Registration Date']];
      (data || []).forEach((r: any) => {
        rows.push([
          r.event?.title || '',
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
      a.download = `${isAttended ? 'all_attended' : 'all_not_attended'}_events.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Failed to export all CSV', error);
      alert('Failed to export CSV');
    }
  };

  const stats = {
    total: events.length,
    published: events.filter((e) => e.status === 'published').length,
    draft: events.filter((e) => e.status === 'draft').length,
    completed: events.filter((e) => e.status === 'completed').length,
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const eventTypeData = Object.entries(
    events.reduce<Record<string, number>>((acc, ev) => {
      const key = ev.event_type || 'other';
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {})
  ).map(([name, value]) => ({ name, value }));

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h2 className="text-3xl font-bold text-gray-900 mb-2">Event Management</h2>
            <p className="text-gray-600">Create and manage your college events</p>
          </div>
            <div className="flex items-center space-x-4">
            <div className="rounded-lg bg-white border border-gray-200">
              <button
                onClick={() => setViewMode('all')}
                className={`px-3 py-2 ${viewMode === 'all' ? 'bg-blue-600 text-white' : 'text-gray-600'}`}
              >
                All Events
              </button>
              <button
                onClick={() => setViewMode('mine')}
                className={`px-3 py-2 ${viewMode === 'mine' ? 'bg-blue-600 text-white' : 'text-gray-600'}`}
              >
                My Events
              </button>
            </div>
              <div className="hidden sm:flex items-center space-x-2">
                <button
                  onClick={() => exportAllAttendanceCSV(true)}
                  className={`px-3 py-2 bg-green-100 rounded-md text-sm text-green-700 hover:bg-green-200 ${events.length === 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                  disabled={events.length === 0}
                  title="Export attended students for visible events"
                >
                  Export All Attended
                </button>
                <button
                  onClick={() => exportAllAttendanceCSV(false)}
                  className={`px-3 py-2 bg-gray-100 rounded-md text-sm text-gray-700 hover:bg-gray-200 ${events.length === 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                  disabled={events.length === 0}
                  title="Export not-attended students for visible events"
                >
                  Export All Not Attended
                </button>
              </div>
            <button
              onClick={() => setShowCreateModal(true)}
            className="flex items-center space-x-2 px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition"
          >
            <Plus className="w-5 h-5" />
            <span>Create Event</span>
          </button>
          </div>
        </div>

        {/* Charts Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200" ref={pieRef}>
            <h4 className="text-sm font-medium text-gray-700 mb-3">Event Type Breakdown</h4>
            <EventTypePie data={eventTypeData} />
              <div className="mt-3 flex justify-end space-x-2">
                <button
                  onClick={async () => {
                    if (!pieRef.current) return;
                    const canvas = await html2canvas(pieRef.current);
                    const dataUrl = canvas.toDataURL('image/png');
                    const a = document.createElement('a');
                    a.href = dataUrl;
                    a.download = 'event-type-pie.png';
                    a.click();
                  }}
                  className="px-3 py-1 bg-gray-200 rounded-md text-sm"
                >
                  Export PNG
                </button>
                <button
                  onClick={async () => {
                    if (!pieRef.current) return;
                    const canvas = await html2canvas(pieRef.current);
                    const imgData = canvas.toDataURL('image/png');
                    const pdf = new jsPDF();
                    pdf.addImage(imgData, 'PNG', 0, 0, 190, 100);
                    pdf.save('event-type-pie.pdf');
                  }}
                  className="px-3 py-1 bg-gray-200 rounded-md text-sm"
                >
                  Export PDF
                </button>
              </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200" ref={barRef}>
            <h4 className="text-sm font-medium text-gray-700 mb-3">Registrations Per Event</h4>
            <RegistrationsBar data={registrationsByEvent.map((r) => ({ name: r.name, registrations: r.registered }))} />
            <div className="mt-3 flex justify-end space-x-2">
              <button
                onClick={async () => {
                  if (!barRef.current) return;
                  const canvas = await html2canvas(barRef.current);
                  const a = document.createElement('a');
                  a.href = canvas.toDataURL('image/png');
                  a.download = 'registrations-bar.png';
                  a.click();
                }}
                className="px-3 py-1 bg-gray-200 rounded-md text-sm"
              >
                Export PNG
              </button>
              <button
                onClick={async () => {
                  if (!barRef.current) return;
                  const canvas = await html2canvas(barRef.current);
                  const imgData = canvas.toDataURL('image/png');
                  const pdf = new jsPDF();
                  pdf.addImage(imgData, 'PNG', 0, 0, 190, 100);
                  pdf.save('registrations-bar.pdf');
                }}
                className="px-3 py-1 bg-gray-200 rounded-md text-sm"
              >
                Export PDF
              </button>
              <button
                onClick={() => {
                  setScannerEventId(events.length ? events[0].id : null);
                  setShowGlobalScanner(true);
                }}
                className="px-3 py-2 bg-white border border-gray-200 rounded-md text-sm text-gray-700 hover:bg-gray-50"
                title="QR / Reference Check"
              >
                QR Check
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200" ref={lineRef}>
            <h4 className="text-sm font-medium text-gray-700 mb-3">Registrations Timeline</h4>
            <div className="mb-3 flex items-center justify-between">
              <div className="text-sm text-gray-500">Filter range</div>
              <select
                value={timelineRange}
                onChange={(e) => setTimelineRange(e.target.value as 'all' | '7' | '30' | '90')}
                className="ml-3 px-2 py-1 border border-gray-200 rounded-md bg-white text-sm"
              >
                <option value="all">All</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
              </select>
            </div>
            <RegistrationLine data={
              (timelineRange === 'all' ? registrationTimeline : registrationTimeline.filter((d) => {
                const days = parseInt(timelineRange, 10);
                if (!days) return true;
                const cutoff = new Date();
                cutoff.setDate(cutoff.getDate() - days);
                return new Date(d.date) >= cutoff;
              }))
            } />
            <div className="mt-3 flex justify-end space-x-2">
              <button
                onClick={async () => {
                  if (!lineRef.current) return;
                  const canvas = await html2canvas(lineRef.current);
                  const a = document.createElement('a');
                  a.href = canvas.toDataURL('image/png');
                  a.download = 'registration-line.png';
                  a.click();
                }}
                className="px-3 py-1 bg-gray-200 rounded-md text-sm"
              >
                Export PNG
              </button>
              <button
                onClick={async () => {
                  if (!lineRef.current) return;
                  const canvas = await html2canvas(lineRef.current);
                  const imgData = canvas.toDataURL('image/png');
                  const pdf = new jsPDF();
                  pdf.addImage(imgData, 'PNG', 0, 0, 190, 100);
                  pdf.save('registration-line.pdf');
                }}
                className="px-3 py-1 bg-gray-200 rounded-md text-sm"
              >
                Export PDF
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-1 gap-6 mb-8">
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200" ref={comboRef}>
            <h4 className="text-sm font-medium text-gray-700 mb-3">Registered vs Attended (Combo)</h4>
            <ComboChart data={registrationsByEvent.map((r) => ({ name: r.name, registered: r.registered, attended: r.attended }))} />
            <div className="mt-3 flex justify-end space-x-2">
              <button
                onClick={async () => {
                  if (!comboRef.current) return;
                  const canvas = await html2canvas(comboRef.current);
                  const a = document.createElement('a');
                  a.href = canvas.toDataURL('image/png');
                  a.download = 'combo-chart.png';
                  a.click();
                }}
                className="px-3 py-1 bg-gray-200 rounded-md text-sm"
              >
                Export PNG
              </button>
              <button
                onClick={async () => {
                  if (!comboRef.current) return;
                  const canvas = await html2canvas(comboRef.current);
                  const imgData = canvas.toDataURL('image/png');
                  const pdf = new jsPDF();
                  pdf.addImage(imgData, 'PNG', 0, 0, 190, 100);
                  pdf.save('combo-chart.pdf');
                }}
                className="px-3 py-1 bg-gray-200 rounded-md text-sm"
              >
                Export PDF
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Total Events</p>
                <p className="text-2xl font-bold text-gray-900">{stats.total}</p>
              </div>
              <Calendar className="w-10 h-10 text-blue-600" />
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Published</p>
                <p className="text-2xl font-bold text-gray-900">{stats.published}</p>
              </div>
              <CheckCircle className="w-10 h-10 text-green-600" />
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Drafts</p>
                <p className="text-2xl font-bold text-gray-900">{stats.draft}</p>
              </div>
              <Edit className="w-10 h-10 text-yellow-600" />
            </div>
          </div>

          <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-600 mb-1">Completed</p>
                <p className="text-2xl font-bold text-gray-900">{stats.completed}</p>
              </div>
              <BarChart className="w-10 h-10 text-cyan-600" />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
          </div>
        ) : events.length === 0 ? (
          <div className="bg-white rounded-xl p-12 text-center">
            <Calendar className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No events yet</h3>
            <p className="text-gray-600 mb-6">Create your first event to get started</p>
            <button
              onClick={() => setShowCreateModal(true)}
              className="inline-flex items-center space-x-2 px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition"
            >
              <Plus className="w-5 h-5" />
              <span>Create Event</span>
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Event
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Date
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Type
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Attended
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Not Attended
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {events.map((event) => (
                  <tr key={event.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div>
                        <div className="text-sm font-medium text-gray-900">{event.title}</div>
                        <div className="text-sm text-gray-500">{event.location}</div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {formatDate(event.event_date)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-1 text-xs font-medium rounded-full ${
                          event.status === 'published'
                            ? 'bg-green-100 text-green-800'
                            : event.status === 'draft'
                            ? 'bg-yellow-100 text-yellow-800'
                            : event.status === 'completed'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-gray-100 text-gray-800'
                        }`}
                      >
                        {event.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 capitalize">
                      {event.event_type || 'N/A'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {(() => {
                        const s = registrationsByEvent.find((r) => r.eventId === event.id);
                        return s ? s.attended : 0;
                      })()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                      {(() => {
                        const s = registrationsByEvent.find((r) => r.eventId === event.id);
                        return s ? Math.max(0, s.registered - s.attended) : 0;
                      })()}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <div className="flex justify-end space-x-2">
                        {event.status === 'draft' && event.coordinator_id === profile?.id && (
                          <button
                            onClick={() => handlePublishEvent(event.id)}
                            className="text-green-600 hover:text-green-900"
                            title="Publish"
                          >
                            <CheckCircle className="w-5 h-5" />
                          </button>
                        )}
                        <button
                          onClick={() => setManagingParticipants(event)}
                          className="text-cyan-600 hover:text-cyan-900"
                          title="Manage Participants"
                        >
                          <Users className="w-5 h-5" />
                        </button>
                        <button
                          onClick={() => event.coordinator_id === profile?.id ? setEditingEvent(event) : null}
                          className="text-blue-600 hover:text-blue-900"
                          title="Edit"
                        >
                          <Edit className="w-5 h-5" />
                        </button>
                        <button
                          onClick={() => event.coordinator_id === profile?.id ? handleDeleteEvent(event.id) : null}
                          className="text-red-600 hover:text-red-900"
                          title="Delete"
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                        <button
                          onClick={() => exportAttendanceCSV(event.id, true)}
                          className="text-green-600 hover:text-green-900"
                          title="Download Attended CSV"
                        >
                          Att CSV
                        </button>
                        <button
                          onClick={() => exportAttendanceCSV(event.id, false)}
                          className="text-gray-600 hover:text-gray-900"
                          title="Download Not Attended CSV"
                        >
                          NotAtt CSV
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {(showCreateModal || editingEvent) && (
        <EventFormModal
          event={editingEvent}
          departments={departments}
          onClose={() => {
            setShowCreateModal(false);
            setEditingEvent(null);
          }}
          onSuccess={() => {
            loadEvents();
            setShowCreateModal(false);
            setEditingEvent(null);
          }}
        />
      )}

      {showGlobalScanner && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">QR / Reference Check</h3>
              <button onClick={() => setShowGlobalScanner(false)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="mb-4">
              <label className="block text-sm text-gray-600 mb-2">Select Event (optional)</label>
              <select value={scannerEventId || ''} onChange={(e) => setScannerEventId(e.target.value || null)} className="w-full p-2 border border-gray-200 rounded">
                <option value=''>All Events</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.title}</option>
                ))}
              </select>
            </div>
            <div>
              <QRScanner eventId={scannerEventId || undefined} onClose={() => setShowGlobalScanner(false)} onScanned={() => { loadEvents(viewMode); setShowGlobalScanner(false); }} />
            </div>
          </div>
        </div>
      )}

      {managingParticipants && (
        <EnhancedParticipantManager
          event={managingParticipants}
          onClose={() => setManagingParticipants(null)}
        />
      )}
    </div>
  );
}

interface EventFormModalProps {
  event: Event | null;
  departments: Department[];
  onClose: () => void;
  onSuccess: () => void;
}

function EventFormModal({ event, departments, onClose, onSuccess }: EventFormModalProps) {
  const { profile } = useAuth();
  const [formData, setFormData] = useState({
    title: event?.title || '',
    description: event?.description || '',
    event_date: event?.event_date ? event.event_date.slice(0, 16) : '',
    end_date: event?.end_date ? event.end_date.slice(0, 16) : '',
    location: event?.location || '',
    department_id: event?.department_id || '',
    capacity: event?.capacity || '',
    registration_deadline: event?.registration_deadline
      ? event.registration_deadline.slice(0, 16)
      : '',
    event_type: event?.event_type || 'workshop',
    requirements: event?.requirements || '',
    status: event?.status || 'draft',
  });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    setLoading(true);

    try {
      const eventData = {
        ...formData,
        coordinator_id: profile.id,
        capacity: formData.capacity ? parseInt(formData.capacity.toString()) : null,
        department_id: formData.department_id || null,
        end_date: formData.end_date || null,
        registration_deadline: formData.registration_deadline || null,
      };

      if (event) {
        const { error } = await supabase
          .from('events')
          .update(eventData)
          .eq('id', event.id);

        if (error) throw error;
      } else {
        const { error } = await supabase.from('events').insert(eventData);

        if (error) throw error;
      }

      onSuccess();
    } catch (error) {
      console.error('Error saving event:', error);
      alert('Failed to save event');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-6">
            {event ? 'Edit Event' : 'Create New Event'}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Event Title
              </label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Description
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                rows={3}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Event Type
                </label>
                <select
                  value={formData.event_type}
                  onChange={(e) => setFormData({ ...formData, event_type: e.target.value as 'workshop' | 'seminar' | 'competition' | 'cultural' | 'technical' | 'sports' | 'other' })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="workshop">Workshop</option>
                  <option value="seminar">Seminar</option>
                  <option value="competition">Competition</option>
                  <option value="cultural">Cultural</option>
                  <option value="technical">Technical</option>
                  <option value="sports">Sports</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Department
                </label>
                <select
                  value={formData.department_id}
                  onChange={(e) => setFormData({ ...formData, department_id: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                >
                  <option value="">Select Department</option>
                  {departments.map((dept) => (
                    <option key={dept.id} value={dept.id}>
                      {dept.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Start Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={formData.event_date}
                  onChange={(e) => setFormData({ ...formData, event_date: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  End Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={formData.end_date}
                  onChange={(e) => setFormData({ ...formData, end_date: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Location</label>
              <input
                type="text"
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Capacity</label>
                <input
                  type="number"
                  value={formData.capacity}
                  onChange={(e) => setFormData({ ...formData, capacity: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Registration Deadline
                </label>
                <input
                  type="datetime-local"
                  value={formData.registration_deadline}
                  onChange={(e) =>
                    setFormData({ ...formData, registration_deadline: e.target.value })
                  }
                  className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Requirements
              </label>
              <textarea
                value={formData.requirements}
                onChange={(e) => setFormData({ ...formData, requirements: e.target.value })}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                rows={2}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Status</label>
              <select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as 'draft' | 'published' | 'ongoing' | 'completed' | 'cancelled' })}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div className="flex space-x-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 px-6 py-3 border border-gray-300 text-gray-700 rounded-lg font-medium hover:bg-gray-50 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 px-6 py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition disabled:opacity-50"
              >
                {loading ? 'Saving...' : event ? 'Update Event' : 'Create Event'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
