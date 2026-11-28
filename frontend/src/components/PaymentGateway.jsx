import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { checkoutApi, errorMessage } from '@/services/checkoutApi';

const SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

// Load Razorpay's script once.
const loadRazorpayScript = () => {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    let script = document.querySelector(`script[src="${SCRIPT_SRC}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = SCRIPT_SRC;
      document.body.appendChild(script);
    }
    script.addEventListener('load', () => resolve(true));
    script.addEventListener('error', () => resolve(false));
  });
};

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Pay button for Razorpay.
 *  - prepare(): asks the server for the Razorpay order of this checkout (the server prices the cart,
 *    and re-uses the same Razorpay order on every click, so one checkout can only be paid once).
 *  - onPaid(orderId): called once the server has created the order.
 * stage: idle -> preparing -> paying (Razorpay open) -> confirming -> done
 */
const PaymentGateway = ({ amount, prepare, onPaid, onCancel, checkoutId, disabled = false, disabledReason = 'Please complete all required details before proceeding.' }) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stage, setStage] = useState('idle');
  const [isTestKey, setIsTestKey] = useState(String(import.meta.env.VITE_RAZORPAY_KEY_ID || '').startsWith('rzp_test_'));
  const stageRef = useRef('idle');
  const watchdog = useRef(null);
  const busy = stage !== 'idle';

  const setStageBoth = (s) => { stageRef.current = s; setStage(s); };

  const stopWatchdog = () => { if (watchdog.current) { clearInterval(watchdog.current); watchdog.current = null; } };
  useEffect(() => stopWatchdog, []);

  // Razorpay doesn't always call ondismiss (e.g. closing its error screen). Watch its container:
  // once it is hidden while we're still "paying", the customer closed it -> reset the button.
  const startWatchdog = () => {
    stopWatchdog();
    const startedAt = Date.now();
    watchdog.current = setInterval(() => {
      if (stageRef.current !== 'paying') { stopWatchdog(); return; }
      const container = document.querySelector('.razorpay-container');
      const hidden = !container || window.getComputedStyle(container).display === 'none' || container.offsetHeight === 0;
      if (hidden && Date.now() - startedAt > 1500) {
        stopWatchdog();
        setStageBoth('idle');
        toast({ title: 'Payment window closed', description: 'No money was taken. You can try again.' });
      }
    }, 700);
  };

  // Confirm with the server; retry on network/server errors (the server is idempotent).
  const confirm = async (response) => {
    setStageBoth('confirming');
    stopWatchdog();
    const payload = {
      razorpay_order_id: response.razorpay_order_id,
      razorpay_payment_id: response.razorpay_payment_id,
      razorpay_signature: response.razorpay_signature,
    };
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const { orderId } = await checkoutApi.verify(payload);
        setStageBoth('done');
        await onPaid(orderId);
        return;
      } catch (e) {
        if (e?.response?.status === 400) {
          setStageBoth('idle');
          toast({ title: 'Payment could not be verified', description: `${errorMessage(e)} If money was deducted, contact support with payment ID ${response.razorpay_payment_id}.`, variant: 'destructive', duration: 30000 });
          return;
        }
        await wait(1500 * (attempt + 1));
      }
    }
    // Couldn't reach the server: ask for the checkout status (it reconciles with Razorpay).
    try {
      const s = checkoutId ? await checkoutApi.status(checkoutId) : null;
      if (s?.status === 'completed' && s.orderId) { setStageBoth('done'); await onPaid(s.orderId); return; }
    } catch { /* fall through */ }
    setStageBoth('idle');
    toast({
      title: 'Payment received — confirming your order',
      description: `Please don't pay again. Your order will appear in your dashboard shortly (payment ID ${response.razorpay_payment_id}).`,
      duration: 60000,
    });
  };

  const handlePayment = async () => {
    if (busy) return; // no double clicks
    if (disabled) {
      toast({ title: 'Incomplete details', description: disabledReason, variant: 'destructive' });
      return;
    }
    if (!user) {
      toast({ title: 'Authentication required', description: 'Please sign in to make a payment', variant: 'destructive' });
      navigate('/login', { state: { from: window.location.pathname } });
      return;
    }

    setStageBoth('preparing');
    try {
      const [scriptLoaded, order] = await Promise.all([loadRazorpayScript(), prepare()]);
      if (order?.alreadyCompleted) { setStageBoth('done'); await onPaid(order.orderId); return; }
      if (!scriptLoaded || !window.Razorpay) throw new Error('Could not load the payment gateway. Check your connection and try again.');
      if (!order?.razorpayOrderId || !order?.keyId) throw new Error('Could not start the payment. Please try again.');
      setIsTestKey(String(order.keyId).startsWith('rzp_test_'));

      const rz = new window.Razorpay({
        key: order.keyId, // from the server, so it always matches the account that created the order
        amount: order.amountPaise,
        currency: order.currency || 'INR',
        name: 'VaquaH',
        description: 'VaquaH Order Payment',
        order_id: order.razorpayOrderId,
        handler: (response) => { confirm(response); },
        prefill: { name: user.name, email: user.email, contact: user.phone || '' },
        theme: { color: '#0891b2' },
        retry: { enabled: true },
        modal: {
          ondismiss: () => {
            if (stageRef.current === 'paying') {
              stopWatchdog();
              setStageBoth('idle');
              toast({ title: 'Payment cancelled', description: 'No money was taken. You can try again.' });
            }
          },
        },
      });
      rz.on('payment.failed', (resp) => {
        // Razorpay keeps its window open so the customer can retry with another method.
        toast({ title: 'Payment failed', description: resp?.error?.description || 'Please try another payment method.', variant: 'destructive' });
      });
      setStageBoth('paying');
      rz.open();
      startWatchdog();
    } catch (e) {
      stopWatchdog();
      setStageBoth('idle');
      if (e?.response?.status === 401) navigate('/login', { state: { from: window.location.pathname } });
      toast({ title: 'Payment could not start', description: errorMessage(e, e?.message), variant: 'destructive' });
    }
  };

  const label = {
    idle: `Pay ₹${Number(amount || 0).toFixed(2)} with Razorpay`,
    preparing: 'Starting secure payment…',
    paying: 'Complete the payment in the Razorpay window…',
    confirming: 'Confirming your payment…',
    done: 'Payment successful',
  }[stage];

  return (
    <div className="bg-white p-6 rounded-lg shadow-md">
      <div className="mb-6">
        <h2 className="text-2xl font-bold mb-2">Payment Details</h2>
        <p className="text-gray-600">Amount to pay: <span className="font-bold">₹{Number(amount || 0).toFixed(2)}</span></p>
      </div>

      <div className="space-y-4">
        <div className="bg-blue-50 border border-blue-200 rounded-md p-4 mb-4">
          <p className="text-sm text-blue-700 flex items-start">
            <AlertCircle size={16} className="mr-2 mt-0.5" />
            {user
              ? "We use Razorpay for secure payment processing. Click 'Pay' to continue."
              : 'Please sign in to continue with payment.'}
          </p>
        </div>

        <Button
          onClick={handlePayment}
          className="w-full bg-vaquah-blue hover:bg-vaquah-dark-blue"
          disabled={busy || disabled}
        >
          {label}
        </Button>

        {disabled && (
          <div className="text-xs text-red-600 mt-1">{disabledReason}</div>
        )}

        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          className="w-full mt-2"
          disabled={stage === 'confirming' || stage === 'done'}
        >
          Back to cart
        </Button>
      </div>

      {isTestKey && (
        <div className="mt-6 text-center text-sm text-gray-500">
          <p>This is using Razorpay Test Mode.</p>
          <p>No actual payments will be processed.</p>
        </div>
      )}
    </div>
  );
};

export default PaymentGateway;
