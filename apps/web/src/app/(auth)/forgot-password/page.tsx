"use client";
import React, { useState } from "react";
import Link from "next/link";
import { Card, Col, Container, Input, Label, Row, Button, Form, Alert } from "reactstrap";
import AuthSlider from "@/components/auth/AuthSlider";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  return (
    <div className="auth-page-wrapper auth-bg-cover py-5 d-flex justify-content-center align-items-center min-vh-100">
      <div className="bg-overlay"></div>
      <div className="auth-page-content overflow-hidden pt-lg-5">
        <Container>
          <Row>
            <Col lg={12}>
              <Card className="overflow-hidden card-bg-fill galaxy-border-none">
                <Row className="g-0">
                  <AuthSlider />
                  <Col lg={6}>
                    <div className="p-lg-5 p-4">
                      <h5 className="text-primary">Şifremi unuttum</h5>
                      <p className="text-muted">E-postanı gir, sıfırlama bağlantısı gönderelim.</p>
                      {sent ? (
                        <Alert color="success">
                          Eğer bu e-posta kayıtlıysa, sıfırlama bağlantısı gönderildi. (E-posta
                          gönderimi yakında aktifleşecek.)
                        </Alert>
                      ) : (
                        <Form
                          onSubmit={(e) => {
                            e.preventDefault();
                            setSent(true);
                          }}
                        >
                          <div className="mb-3">
                            <Label htmlFor="email" className="form-label">E-posta</Label>
                            <Input id="email" name="email" type="email" required />
                          </div>
                          <Button color="success" className="w-100" type="submit">
                            Sıfırlama bağlantısı gönder
                          </Button>
                        </Form>
                      )}
                      <div className="mt-4 text-center">
                        <Link href="/login" className="text-primary">Girişe dön</Link>
                      </div>
                    </div>
                  </Col>
                </Row>
              </Card>
            </Col>
          </Row>
        </Container>
      </div>
    </div>
  );
}
