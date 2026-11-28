import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { CreditCard, AlertCircle } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/context/AuthContext';
import { useNavigate } from 'react-router-dom';

const PaymentGateway = ({ amount, onSuccess, onCancel, disabled = false, disabledReason = 'Please complete all required details before proceeding.' }) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  // Load Razorpay's script once (it used to be appended again on every click).
  const loadRazorpayScript = () => {
    if (window.Razorpay) return Promise.resolve(true);
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    return new Promise((resolve) => {
      const script = existing || document.createElement('script');
      script.addEventListener('load', () => resolve(true));
      script.addEventListener('error', () => resolve(false));
      if (!existing) {
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        document.body.appendChild(script);
      }
    });
  };

  const isTestKey = String(import.meta.env.VITE_RAZORPAY_KEY_ID || '').startsWith('rzp_test_');

  const handlePayment = async () => {
    if (disabled) {
      toast({
        title: 'Incomplete details',
        description: disabledReason,
        variant: 'destructive',
      });
      return;
    }

    if (!user) {
      toast({
        title: "Authentication required",
        description: "Please sign in to make a payment",
        variant: "destructive",
      });
      // Redirect to login page, storing the return path
      navigate('/login', { state: { from: window.location.pathname } });
      return;
    }

    setLoading(true);

    // Load Razorpay script
    const scriptLoaded = await loadRazorpayScript();
    if (!scriptLoaded) {
      toast({
        title: "Payment failed",
        description: "Failed to load payment gateway",
        variant: "destructive",
      });
      setLoading(false);
      return;
    }

    // Create Razorpay order on the backend
    let orderId;
    try {
      const { orderService } = await import('@/services/orderService');
      const order = await orderService.createRazorpayOrder({
        amount: Math.round(amount * 100),
        currency: 'INR',
        receipt: 'order_' + Math.floor(Math.random() * 1000000),
      });
      orderId = order.id;
    } catch (e) {
      toast({
        title: 'Payment failed',
        description: 'Unable to create payment order',
        variant: 'destructive',
      });
      setLoading(false);
      return;
    }

    const options = {
      key: import.meta.env.VITE_RAZORPAY_KEY_ID,
      amount: Math.round(amount * 100),
      currency: "INR",
      name: "VaquaH",
      description: "VaquaH Order Payment",
      order_id: orderId,
      handler: function (response) {
        (async () => {
          const { orderService } = await import('@/services/orderService');
          const payload = {
            razorpay_order_id: response.razorpay_order_id,
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_signature: response.razorpay_signature,
          };
          // Verify the signature (retry once on network/server errors).
          let verified = null; // true = valid, false = invalid signature, null = couldn't check
          for (let attempt = 0; attempt < 2 && verified === null; attempt++) {
            try {
              const v = await orderService.verifyRazorpayPayment(payload);
              verified = v?.valid === true;
            } catch (err) {
              if (err?.response?.status === 400) verified = false; // genuinely invalid
              else await new Promise((r) => setTimeout(r, 1500));
            }
          }
          try {
            if (verified === false) {
              toast({
                title: 'Payment could not be verified',
                description: `If money was deducted, contact support with payment ID ${response.razorpay_payment_id}.`,
                variant: 'destructive',
              });
              return;
            }
            // Money has been taken: always record the order. If we couldn't reach the verifier,
            // it is saved as "pending verification" for the team to confirm.
            await onSuccess(response.razorpay_payment_id, { verified: verified === true, razorpayOrderId: response.razorpay_order_id });
          } finally {
            setLoading(false); // only now: keeps the Pay button disabled while the order is saved
          }
        })();
      },
      prefill: {
        name: user.name,
        email: user.email,
        contact: user.phone || ""
      },
      notes: {
        address: "VaquaH Corporate Office, Mumbai"
      },
      theme: {
        color: "#3399cc"
      },
      modal: {
        ondismiss: function () {
          setLoading(false);
          toast({ title: 'Payment cancelled', description: 'You can try again whenever you are ready.' });
        }
      }
    };

    try {
      const paymentObject = new window.Razorpay(options);
      paymentObject.open();
    } catch (error) {
      console.error("Razorpay error:", error);
      toast({
        title: "Payment failed",
        description: error?.message || "Something went wrong with the payment gateway",
        variant: "destructive",
      });
      setLoading(false);
    }
  };

  return (
    <div className="bg-white p-6 rounded-lg shadow-md">
      <div className="mb-6">
        <h2 className="text-2xl font-bold mb-2">Payment Details</h2>
        <p className="text-gray-600">Amount to pay: <span className="font-bold">₹{amount.toFixed(2)}</span></p>
      </div>

      <div className="space-y-4">
        <div className="bg-blue-50 border border-blue-200 rounded-md p-4 mb-4">
          <p className="text-sm text-blue-700 flex items-start">
            <AlertCircle size={16} className="mr-2 mt-0.5" />
            {user ? 
              "We use Razorpay for secure payment processing. Click the 'Pay Now' button to proceed with payment." : 
              "Please sign in to continue with payment."
            }
          </p>
        </div>

        <Button 
          onClick={handlePayment} 
          className="w-full bg-vaquah-blue hover:bg-vaquah-dark-blue"
          disabled={loading || disabled}
        >
          {loading ? 'Processing...' : `Pay ₹${amount.toFixed(2)} with Razorpay`}
        </Button>

        {disabled && (
          <div className="text-xs text-red-600 mt-1">{disabledReason}</div>
        )}

        <Button 
          type="button" 
          variant="outline" 
          onClick={onCancel}
          className="w-full mt-2"
          disabled={loading}
        >
          Cancel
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
