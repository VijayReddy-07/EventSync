import { useState, useRef, type ChangeEvent } from 'react';
import { supabase } from '../lib/supabase';
import { Scan, X, CheckCircle } from 'lucide-react';

interface QRScannerProps {
  eventId?: string | null;
  onClose: () => void;
  onScanned: () => void;
}

export default function QRScanner({
  eventId,
  onClose,
  onScanned,
}: QRScannerProps) {
  const [referenceCode, setReferenceCode] = useState('');
  const [scanResult, setScanResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleScan = async (code: string) => {
    setLoading(true);
    setScanResult(null);

    try {
      const cleanCode = code.trim().toUpperCase();

      const query = supabase.from('registrations').select('*').eq('reference_code', cleanCode);
      const q = eventId ? query.eq('event_id', eventId) : query;
      const { data: registration, error: regError } = await q.maybeSingle();

      if (regError) throw regError;

      if (!registration) {
        setScanResult({
          success: false,
          message:
            'Invalid QR code or reference code. No matching registration found.',
        });
        return;
      }

      if (registration.status === 'attended') {
        setScanResult({
          success: false,
          message: 'This student has already checked in for this event.',
        });
        return;
      }

      const { error: updateError } = await supabase
        .from('registrations')
        .update({
          status: 'attended',
          attendance_marked: true,
        })
        .eq('id', registration.id);

      if (updateError) throw updateError;

      setScanResult({
        success: true,
        message: 'Student checked in successfully!',
      });

      setReferenceCode('');
      onScanned();

      setTimeout(() => {
        setScanResult(null);
        inputRef.current?.focus();
      }, 2000);
    } catch (error) {
      setScanResult({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : 'Failed to process QR code',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setReferenceCode(value);

    // QR scanners usually paste fast & long strings
    if (value.length > 20) {
      handleScan(value);
    }
  };

  const handleManualScan = () => {
    if (referenceCode.trim()) {
      handleScan(referenceCode);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8">
        {/* Header */}
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-gray-900">
            QR Code Scanner
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* Scanner Input */}
        <div className="space-y-4">
          <div className="rounded-lg border-2 border-blue-200 bg-blue-50 p-6 text-center">
            <Scan className="mx-auto mb-3 h-12 w-12 text-blue-600" />
            <p className="mb-4 text-sm text-gray-600">
              Scan QR code or enter reference code below
            </p>
            <input
              ref={inputRef}
              type="text"
              value={referenceCode}
              onChange={handleInputChange}
              placeholder="Scan QR code here..."
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-center text-lg font-mono focus:border-transparent focus:ring-2 focus:ring-blue-500"
              autoFocus
            />
          </div>

          {/* Result Message */}
          {scanResult && (
            <div
              className={`flex items-start space-x-3 rounded-lg p-4 ${
                scanResult.success
                  ? 'border border-green-200 bg-green-50'
                  : 'border border-red-200 bg-red-50'
              }`}
            >
              {scanResult.success ? (
                <CheckCircle className="mt-0.5 h-5 w-5 text-green-600" />
              ) : (
                <X className="mt-0.5 h-5 w-5 text-red-600" />
              )}
              <p
                className={`text-sm ${
                  scanResult.success
                    ? 'text-green-800'
                    : 'text-red-800'
                }`}
              >
                {scanResult.message}
              </p>
            </div>
          )}

          {/* Buttons */}
          <div className="flex space-x-2 pt-4">
            <button
              onClick={onClose}
              className="flex-1 rounded-lg border border-gray-300 px-4 py-2 font-medium text-gray-700 transition hover:bg-gray-50"
            >
              Close
            </button>
            <button
              onClick={handleManualScan}
              disabled={loading || !referenceCode.trim()}
              className="flex-1 rounded-lg bg-blue-600 px-4 py-2 font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? 'Checking...' : 'Check In'}
            </button>
          </div>
        </div>

        {/* Info */}
        <div className="mt-6 rounded-lg bg-gray-50 p-4 text-xs text-gray-600">
          <p className="mb-2 font-medium">How it works:</p>
          <ul className="space-y-1">
            <li>• Scan QR code using a scanner or camera</li>
            <li>• Or paste the reference code manually</li>
            <li>• Press Check In to mark attendance</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
