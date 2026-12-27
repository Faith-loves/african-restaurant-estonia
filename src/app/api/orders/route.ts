import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { adminAuth } from "@/lib/firebase/admin";

import { adminDb } from "@/lib/firebase/admin";
import {
  sendCustomerOrderConfirmation,
  sendRestaurantOrderEmail,
} from "@/lib/email/orderEmails";
import { createAdminNotification } from "@/lib/admin/notifications";
import { retiredMenuIds, isAddOnOnlyMenuItem, projectMenuClassification } from "@/data/menuCategories";
import { canonicalAddOnName } from "@/data/menuAddOnGroups";
import { effectiveAddOnGroups } from "@/data/menuOperations";
import { loadMenuOperations } from "@/lib/server/menuOperations";
import { addOnCost, MAX_ADD_ON_QUANTITY } from "@/lib/cartAddOns";
import { allowPublicMutation } from "@/lib/server/rateLimit";
import { getGuestTokenFromRequest, hashGuestToken } from "@/lib/server/guestSession";

type SubmittedAddOn = {
  name?: unknown;
  price?: unknown;
  quantity?: unknown;
};

type SubmittedCartItem = {
  id?: unknown;
  menuItemId?: unknown;
  name?: unknown;

  size?: {
    label?: unknown;
    price?: unknown;
  };

  addOns?: SubmittedAddOn[];
  quantity?: unknown;
};

type SubmittedOrderDetails = {
  fulfilment?: unknown;

  name?: unknown;
  phone?: unknown;
  email?: unknown;

  address?: unknown;
  city?: unknown;
  postalCode?: unknown;

  orderingForSomeoneElse?: unknown;

  recipientName?: unknown;
  recipientPhone?: unknown;

  notes?: unknown;
};

type OrderRequestBody = {
  details?: SubmittedOrderDetails;
  items?: SubmittedCartItem[];
  idempotencyKey?: unknown;
  confirmCurrentPrices?: unknown;
};

type FirestoreMenuSize = {
  label?: unknown;
  price?: unknown;
};

type FirestoreMenuAddOn = {
  name?: unknown;
  price?: unknown;
};

type FirestoreMenuItem = {
  category?: unknown;
  isVegan?: unknown;
  isSoup?: unknown;
  menuCategoryRevision?: unknown;
  tags?: unknown;
  name?: unknown;
  estonianName?: unknown;
  sizes?: FirestoreMenuSize[];
  addOns?: FirestoreMenuAddOn[];

  available?: unknown;
  pricePending?: unknown;
  isTodayMenu?: unknown;
  archived?: unknown;
};

type ValidatedOrderItem = {
  menuItemId: string;
  name: string;
  estonianName?: string;

  size: {
    label: string;
    price: number;
  };

  addOns: {
    name: string;
    price: number;
    quantity: number;
  }[];

  quantity: number;
  unitTotal: number;
  lineTotal: number;
};

const MAX_ITEMS = 50;
const MAX_QUANTITY = 99;

function cleanText(
  value: unknown,
  maximumLength: number
) {
  if (typeof value !== "string") {
    return "";
  }

  return value
    .trim()
    .slice(0, maximumLength);
}

function normaliseLabel(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("en-US");
}

function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    value
  );
}

function roundCurrency(value: number) {
  return Math.round(
    (value + Number.EPSILON) * 100
  ) / 100;
}

function createOrderReference() {
  const now = new Date();

  const datePart = [
    now.getUTCFullYear(),
    String(
      now.getUTCMonth() + 1
    ).padStart(2, "0"),
    String(
      now.getUTCDate()
    ).padStart(2, "0"),
  ].join("");

  const randomPart =
    crypto.randomUUID()
      .replace(/-/g, "")
      .slice(0, 6)
      .toUpperCase();

  return `ARE-${datePart}-${randomPart}`;
}

async function getVerifiedCustomerUid(
  request: Request
) {
  const authorization = request.headers.get("authorization");

  if (!authorization?.startsWith("Bearer ")) {
    return null;
  }

  try {
    const token = authorization.slice("Bearer ".length);
    const decodedToken = await adminAuth.verifyIdToken(token);
    return decodedToken.uid;
  } catch {
    return null;
  }
}

async function getVerifiedGuestSessionId(request: Request) {
  const token = getGuestTokenFromRequest(request);
  if (!token) return null;
  const sessionId = hashGuestToken(token);
  const session = await adminDb.collection("guestSessions").doc(sessionId).get();
  return session.exists ? sessionId : null;
}

export async function POST(
  request: Request
) {
  try {
    let body: OrderRequestBody;

    try {
      body =
        (await request.json()) as OrderRequestBody;
    } catch {
      return NextResponse.json(
        {
          error:
            "The order request is not valid JSON.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        {
          error:
            "The order request must be a JSON object.",
        },
        {
          status: 400,
        }
      );
    }

    const verifiedCustomerUid =
      await getVerifiedCustomerUid(request);
    const verifiedGuestSessionId = verifiedCustomerUid
      ? null
      : await getVerifiedGuestSessionId(request);

    const details = body.details;
    const submittedItems = body.items;

    const idempotencyKey =
      cleanText(
        body.idempotencyKey,
        100
      );

    if (
      !idempotencyKey ||
      !/^[a-zA-Z0-9-]{20,100}$/.test(
        idempotencyKey
      )
    ) {
      return NextResponse.json(
        {
          error:
            "The order submission key is missing or invalid. Please refresh the checkout and try again.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      !details ||
      typeof details !== "object"
    ) {
      return NextResponse.json(
        {
          error:
            "Customer details are required.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      !Array.isArray(submittedItems) ||
      submittedItems.length === 0
    ) {
      return NextResponse.json(
        {
          error:
            "Your order does not contain any items.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      submittedItems.length > MAX_ITEMS
    ) {
      return NextResponse.json(
        {
          error:
            "There are too many items in this order.",
        },
        {
          status: 400,
        }
      );
    }

    const fulfilment =
      details.fulfilment === "delivery"
        ? "delivery"
        : details.fulfilment === "pickup"
          ? "pickup"
          : null;

    if (!fulfilment) {
      return NextResponse.json(
        {
          error:
            "Please choose pickup or delivery.",
        },
        {
          status: 400,
        }
      );
    }

    const customerName =
      cleanText(
        details.name,
        120
      );

    const customerPhone =
      cleanText(
        details.phone,
        50
      );

    const customerEmail =
      cleanText(
        details.email,
        254
      ).toLowerCase();

    const notes =
      cleanText(
        details.notes,
        1500
      );

    if (
      !customerName ||
      !customerPhone ||
      !customerEmail
    ) {
      return NextResponse.json(
        {
          error:
            "Name, phone number and email address are required.",
        },
        {
          status: 400,
        }
      );
    }

    if (
      !isValidEmail(
        customerEmail
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Please enter a valid email address.",
        },
        {
          status: 400,
        }
      );
    }

    const address =
      cleanText(
        details.address,
        250
      );

    const city =
      cleanText(
        details.city,
        100
      );

    const postalCode =
      cleanText(
        details.postalCode,
        30
      );

    if (
      fulfilment === "delivery" &&
      (
        !address ||
        !city ||
        !postalCode
      )
    ) {
      return NextResponse.json(
        {
          error:
            "A complete delivery address is required.",
        },
        {
          status: 400,
        }
      );
    }

    const orderingForSomeoneElse =
      details.orderingForSomeoneElse === true;

    const recipientName =
      cleanText(
        details.recipientName,
        120
      );

    const recipientPhone =
      cleanText(
        details.recipientPhone,
        50
      );

    if (
      fulfilment === "delivery" &&
      orderingForSomeoneElse &&
      (
        !recipientName ||
        !recipientPhone
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Recipient name and phone number are required.",
        },
        {
          status: 400,
        }
      );
    }

    const validatedItems:
      ValidatedOrderItem[] = [];

    let subtotal = 0;

    // Read each distinct meal once instead of waiting for one database round trip per line.
    const menuItemIds = submittedItems.map((item) => cleanText(item?.menuItemId, 200));
    if (menuItemIds.some((id) => !id || id.includes("/"))) {
      return NextResponse.json({ error: "One of the order items is invalid." }, { status: 400 });
    }
    const menuDocuments = await adminDb.getAll(
      ...[...new Set(menuItemIds)].map((id) => adminDb.collection("menuItems").doc(id))
    );
    const menuOperations = await loadMenuOperations();
    const menuById = new Map(menuDocuments.map((document) => [document.id, document]));

    for (
      const submittedItem
      of submittedItems
    ) {
      const menuItemId =
        cleanText(
          submittedItem.menuItemId,
          200
        );

      if (!menuItemId) {
        return NextResponse.json(
          {
            error:
              "One of the order items is invalid.",
          },
          {
            status: 400,
          }
        );
      }

      const quantity =
        typeof submittedItem.quantity ===
          "number" &&
        Number.isInteger(
          submittedItem.quantity
        )
          ? submittedItem.quantity
          : 0;

      if (
        quantity < 1 ||
        quantity > MAX_QUANTITY
      ) {
        return NextResponse.json(
          {
            error:
              "One of the order quantities is invalid.",
          },
          {
            status: 400,
          }
        );
      }

      const menuDocument = menuById.get(menuItemId)!;

      if (
        !menuDocument.exists
      ) {
        return NextResponse.json(
          {
            error:
              "One of the selected meals no longer exists on the menu.",
            menuItemId,
          },
          {
            status: 409,
          }
        );
      }

      const menuItem =
        menuDocument.data() as
          FirestoreMenuItem;

      const menuName =
        cleanText(
          menuItem.name,
          200
        );

      if (!menuName) {
        return NextResponse.json(
          {
            error:
              "One of the menu items is not configured correctly.",
            menuItemId,
          },
          {
            status: 409,
          }
        );
      }

      if (
        menuItem.archived === true || retiredMenuIds.has(menuItemId) || isAddOnOnlyMenuItem(menuItemId, menuItem.category)
      ) {
        return NextResponse.json(
          {
            error:
              `${menuName} is no longer on the menu.`,
            menuItemId,
          },
          {
            status: 409,
          }
        );
      }

      if (
        menuItem.available !== true
      ) {
        return NextResponse.json(
          {
            error:
              `${menuName} is currently unavailable.`,
            menuItemId,
          },
          {
            status: 409,
          }
        );
      }

      if (
        menuItem.isTodayMenu !== true
      ) {
        return NextResponse.json(
          {
            error:
              `${menuName} is not available on today's menu.`,
            menuItemId,
          },
          {
            status: 409,
          }
        );
      }

      if (
        menuItem.pricePending === true
      ) {
        return NextResponse.json(
          {
            error:
              `${menuName} cannot be ordered online until its price has been confirmed.`,
            menuItemId,
          },
          {
            status: 409,
          }
        );
      }

      const requestedSizeLabel =
        cleanText(
          submittedItem.size?.label,
          120
        );

      if (
        !requestedSizeLabel
      ) {
        return NextResponse.json(
          {
            error:
              `Please choose a valid size for ${menuName}.`,
            menuItemId,
          },
          {
            status: 400,
          }
        );
      }

      const sizes =
        Array.isArray(
          menuItem.sizes
        )
          ? menuItem.sizes
          : [];

      const selectedSize =
        sizes.find(
          (size) => {
            const label =
              cleanText(
                size.label,
                120
              );

            return (
              label &&
              normaliseLabel(
                label
              ) ===
                normaliseLabel(
                  requestedSizeLabel
                )
            );
          }
        );

      if (
        !selectedSize ||
        typeof selectedSize.price !==
          "number" ||
        !Number.isFinite(
          selectedSize.price
        ) ||
        selectedSize.price <= 0
      ) {
        return NextResponse.json(
          {
            error:
              `The selected size for ${menuName} is no longer available.`,
            menuItemId,
          },
          {
            status: 409,
          }
        );
      }

      const selectedSizeLabel =
        cleanText(
          selectedSize.label,
          120
        );

      const selectedSizePrice =
        roundCurrency(
          selectedSize.price
        );

      if (body.confirmCurrentPrices === true && (typeof submittedItem.size?.price !== "number" || roundCurrency(submittedItem.size.price) !== selectedSizePrice)) {
        return NextResponse.json({error: `The price of ${menuName} has changed. Please edit this item in your cart and review the new total.`},{status:409});
      }
      const requestedAddOns =
        Array.isArray(
          submittedItem.addOns
        )
          ? submittedItem.addOns
          : [];

      const classification = projectMenuClassification(menuItemId, { ...menuItem });
      const menuAddOns = effectiveAddOnGroups({
        id: menuItemId,
        name: menuName,
        category: classification.category,
        isVegan: classification.isVegan,
        isSoup: classification.isSoup,
        addOns: (Array.isArray(menuItem.addOns) ? menuItem.addOns : []).filter((addOn): addOn is { name: string; price?: number } =>
          !!addOn && typeof addOn.name === "string" && (addOn.price === undefined || typeof addOn.price === "number")),
      }, menuOperations).flatMap(group => group.items);
      const validatedAddOns: { name: string; price: number; quantity: number }[] = [];

      const usedAddOnNames =
        new Set<string>();

      for (
        const requestedAddOn
        of requestedAddOns
      ) {
        if (!requestedAddOn || typeof requestedAddOn !== "object") {
          return NextResponse.json({ error: "Invalid add-on.", menuItemId }, { status: 400 });
        }
        const requestedName = cleanText(requestedAddOn.name, 160);
        const addOnQuantity = requestedAddOn.quantity === undefined ? 1 : requestedAddOn.quantity;
        if (typeof addOnQuantity !== "number" || !Number.isInteger(addOnQuantity) || addOnQuantity < 1 || addOnQuantity > MAX_ADD_ON_QUANTITY) {
          return NextResponse.json({ error: "Invalid add-on quantity.", menuItemId }, { status: 400 });
        }

        if (!requestedName) {
          return NextResponse.json(
            {
              error:
                `One of the extras selected for ${menuName} is invalid.`,
              menuItemId,
            },
            {
              status: 400,
            }
          );
        }

        const normalisedName =
          normaliseLabel(requestedName);

        if (
          usedAddOnNames.has(
            normalisedName
          )
        ) {
          return NextResponse.json({ error: "Duplicate add-on.", menuItemId }, { status: 400 });
        }

        const matchingAddOn =
          menuAddOns.find(
            (addOn) => {
              const name =
                cleanText(
                  addOn.name,
                  160
                );

              return (
                name &&
                (normaliseLabel(name) === normalisedName || normaliseLabel(name) === normaliseLabel(canonicalAddOnName(requestedName)))
              );
            }
          );

        if (
          !matchingAddOn ||
          typeof matchingAddOn.price !==
            "number" ||
          !Number.isFinite(
            matchingAddOn.price
          ) ||
          matchingAddOn.price < 0
        ) {
          return NextResponse.json(
            {
              error:
                `${requestedName} is no longer available as an extra for ${menuName}.`,
              menuItemId,
            },
            {
              status: 409,
            }
          );
        }

        if (body.confirmCurrentPrices === true && (typeof requestedAddOn.price !== "number" || roundCurrency(requestedAddOn.price) !== roundCurrency(matchingAddOn.price))) {
          return NextResponse.json({error: `The price of ${requestedName} has changed. Please edit this item in your cart and review the new total.`},{status:409});
        }
        const matchedKey=normaliseLabel(matchingAddOn.name);
        if(usedAddOnNames.has(matchedKey))return NextResponse.json({error:"Duplicate add-on.",menuItemId},{status:400});
        usedAddOnNames.add(matchedKey);

        validatedAddOns.push({
          name:
            cleanText(
              matchingAddOn.name,
              160
            ),

          price:
            roundCurrency(
              matchingAddOn.price
            ),
          quantity: addOnQuantity,
        });
      }

      const addOnTotal =
        validatedAddOns.reduce(
          (
            total,
            addOn
          ) =>
            total +
            addOnCost(addOn),
          0
        );

      const unitTotal =
        roundCurrency(
          selectedSizePrice +
            addOnTotal
        );

      const lineTotal =
        roundCurrency(
          unitTotal *
            quantity
        );

      subtotal =
        roundCurrency(
          subtotal +
            lineTotal
        );

      const estonianName =
        cleanText(
          menuItem.estonianName,
          200
        );

      validatedItems.push({
        menuItemId,
        name: menuName,

        ...(estonianName
          ? {
              estonianName,
            }
          : {}),

        size: {
          label:
            selectedSizeLabel,
          price:
            selectedSizePrice,
        },

        addOns:
          validatedAddOns,

        quantity,
        unitTotal,
        lineTotal,
      });
    }

    const reference =
      createOrderReference();

    const orderDocument =
      adminDb
        .collection("orders")
        .doc(idempotencyKey);

    const existingOrder =
      await orderDocument.get();

    if (existingOrder.exists) {
      const existingData =
        existingOrder.data();

      return NextResponse.json(
        {
          success: true,
          duplicate: true,
          orderId:
            orderDocument.id,
          reference:
            existingData?.reference,
          subtotal:
            existingData?.subtotal,
          items:
            existingData?.items,
          currency:
            existingData?.currency ??
            "EUR",
          status:
            existingData?.status ??
            "pending_confirmation",
        },
        {
          status: 200,
        }
      );
    }

    const rateLimit = allowPublicMutation(request, "orders");
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many order submissions were received. Please wait a little and try again." },
        { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
      );
    }

    const orderData = {
      reference,

      ...(verifiedCustomerUid
        ? {
            customerUid: verifiedCustomerUid,
            customerType: "registered",
          }
        : {
            customerType: "guest",
            ...(verifiedGuestSessionId ? { guestSessionId: verifiedGuestSessionId } : {}),
          }),

      status:
        "pending_confirmation",

      source:
        "website",

      fulfilment:
        fulfilment as "pickup" | "delivery",

      customer: {
        name:
          customerName,

        phone:
          customerPhone,

        email:
          customerEmail,
      },

      delivery:
        fulfilment ===
        "delivery"
          ? {
              address,
              city,
              postalCode,

              orderingForSomeoneElse,

              ...(orderingForSomeoneElse
                ? {
                    recipientName,
                    recipientPhone,
                  }
                : {}),
            }
          : null,

      notes:
        notes || null,

      items:
        validatedItems,

      currency:
        "EUR",

      subtotal,

      deliveryCharge:
        null,

      finance: {paymentStatus:"pending",method:null,paymentDate:null,baseAmount:subtotal,deliveryCharge:0,vatAmount:null,refunds:[]},

      total:
        subtotal,

      payment: {
        required:
          false,

        status:
          "not_collected_online",
      },

      notificationStatus: {
        restaurantEmail:
          "pending",

        customerEmail:
          "pending",

        whatsapp:
          "pending",
      },

      createdAt:
        FieldValue.serverTimestamp(),

      updatedAt:
        FieldValue.serverTimestamp(),
    };

    try {
      await orderDocument.create(
        orderData
      );
    } catch (error) {
      const duplicateOrder =
        await orderDocument.get();

      if (duplicateOrder.exists) {
        const duplicateData =
          duplicateOrder.data();

        return NextResponse.json(
          {
            success: true,
            duplicate: true,
            orderId:
              orderDocument.id,
            reference:
              duplicateData?.reference,
            subtotal:
              duplicateData?.subtotal,
            items:
              duplicateData?.items,
            currency:
              duplicateData?.currency ??
              "EUR",
            status:
              duplicateData?.status ??
              "pending_confirmation",
          },
          {
            status: 200,
          }
        );
      }

      throw error;
    }

    await createAdminNotification({
      type: "order",
      resourceId: orderDocument.id,
      reference,
      requesterName: customerName,
    });

    const emailOrderData = {
      reference,
      fulfilment:
        fulfilment as "pickup" | "delivery",

      customer: {
        name: customerName,
        phone: customerPhone,
        email: customerEmail,
      },

      delivery:
        fulfilment === "delivery"
          ? {
              address,
              city,
              postalCode,
              orderingForSomeoneElse,

              ...(orderingForSomeoneElse
                ? {
                    recipientName,
                    recipientPhone,
                  }
                : {}),
            }
          : null,

      notes: notes || null,
      items: validatedItems,
      subtotal,
    };

    const results = await Promise.allSettled([
      sendRestaurantOrderEmail(emailOrderData),
      sendCustomerOrderConfirmation(emailOrderData),
    ]);
    const emailStatus = {
      restaurantEmail: results[0].status === "fulfilled" ? "sent" : "failed",
      customerEmail: results[1].status === "fulfilled" ? "sent" : "failed",
    };
    for (const [index, result] of results.entries()) {
      if (result.status === "rejected") {
        console.error(index === 0 ? "Restaurant order email error:" : "Customer confirmation email error:", result.reason);
      }
    }

    await orderDocument.update({
      "notificationStatus.restaurantEmail":
        emailStatus.restaurantEmail,

      "notificationStatus.customerEmail":
        emailStatus.customerEmail,

      updatedAt:
        FieldValue.serverTimestamp(),
    });

    return NextResponse.json(
      {
        success: true,

        orderId:
          orderDocument.id,

        reference,

        subtotal,

        items:
          validatedItems,

        currency:
          "EUR",

        status:
          "pending_confirmation",
      },
      {
        status: 201,
      }
    );
  } catch (error) {
    console.error(
      "Order creation error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "We could not submit your order right now. Please try again.",
      },
      {
        status: 500,
      }
    );
  }
}



