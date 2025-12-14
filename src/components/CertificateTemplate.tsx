import { Award } from 'lucide-react';

interface CertificateTemplateProps {
  type: 'participation' | 'winning';
  awardType?: 'first' | 'second' | 'third' | 'winner';
  studentName: string;
  eventTitle: string;
  eventDate: string;
  certificateCode: string;
  coordinatorName?: string;
}

export default function CertificateTemplate({
  type,
  awardType,
  studentName,
  eventTitle,
  eventDate,
  certificateCode,
  coordinatorName = 'Event Coordinator',
}: CertificateTemplateProps) {
  const isWinning = type === 'winning';
  const awardLabel = {
    first: '1st Place',
    second: '2nd Place',
    third: '3rd Place',
    winner: 'Winner',
  }[awardType || 'winner'];

  const getGradientClass = () => {
    if (!isWinning) return 'from-blue-100 to-cyan-100';
    switch (awardType) {
      case 'first':
        return 'from-yellow-100 to-orange-100';
      case 'second':
        return 'from-slate-100 to-gray-100';
      case 'third':
        return 'from-orange-100 to-red-100';
      default:
        return 'from-purple-100 to-pink-100';
    }
  };

  const getBorderColor = () => {
    if (!isWinning) return 'border-blue-400';
    switch (awardType) {
      case 'first':
        return 'border-yellow-500';
      case 'second':
        return 'border-slate-400';
      case 'third':
        return 'border-orange-400';
      default:
        return 'border-purple-500';
    }
  };

  return (
    <div className="flex items-center justify-center p-4 bg-gray-50">
      <div
        className={`w-full max-w-4xl aspect-video bg-gradient-to-br ${getGradientClass()} rounded-2xl shadow-2xl p-12 border-8 ${getBorderColor()} relative overflow-hidden`}
      >
        <div className="absolute top-6 right-6 opacity-10">
          <Award className="w-32 h-32 text-gray-800" />
        </div>

        <div className="relative z-10 h-full flex flex-col justify-between">
          <div>
            <div className="text-center mb-8">
              <p className="text-sm uppercase tracking-widest text-gray-700 mb-2">
                Certificate of
              </p>
              <h1 className="text-5xl font-bold text-gray-900 mb-2">
                {isWinning ? 'Achievement' : 'Participation'}
              </h1>
            </div>

            {isWinning && (
              <div className="text-center mb-8">
                <div className="inline-block px-6 py-2 bg-white rounded-full shadow-md border-2 border-yellow-400">
                  <p className="text-2xl font-bold text-yellow-600">{awardLabel}</p>
                </div>
              </div>
            )}

            <div className="text-center mb-8">
              <p className="text-base text-gray-700 mb-2">This certificate is proudly presented to</p>
              <p className="text-4xl font-bold text-gray-900 mb-2">{studentName}</p>
            </div>

            <div className="text-center">
              <p className="text-base text-gray-700 mb-1">for their participation in</p>
              <p className="text-2xl font-bold text-gray-900 mb-4">{eventTitle}</p>
              <p className="text-base text-gray-700">Held on {eventDate}</p>
            </div>
          </div>

          <div className="flex items-end justify-between">
            <div>
              <div className="border-t-2 border-gray-800 w-40 mb-2"></div>
              <p className="text-sm font-semibold text-gray-800">{coordinatorName}</p>
              <p className="text-xs text-gray-700">Event Coordinator</p>
            </div>

            <div className="text-right">
              <p className="text-xs text-gray-700 mb-1">Certificate ID</p>
              <p className="text-xs font-mono font-bold text-gray-800">{certificateCode}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
